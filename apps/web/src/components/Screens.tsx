import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useShallow } from 'zustand/react/shallow';
import {
  ArrowDownAZ,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Disc3,
  Download,
  Headphones,
  Heart,
  LayoutGrid,
  Link2,
  List,
  ListMusic,
  ListOrdered,
  ListPlus,
  Loader2,
  MoreHorizontal,
  Music2,
  Palette,
  Pause,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Share2,
  Shuffle,
  Timer,
  Trash2,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { formatDurationSec, type AlbumSummary, type ArtistSummary, type Track, type UserProfile } from '@pmusic/core';
import { computeBlockInsertionSlot } from '@pmusic/sync';
import {
  filterAndSortPlaylistTracks,
  findPlaylistDuplicates,
  type PlaylistSortMode,
} from '../utils/playlist-tools.ts';
import {
  getSyncSupabaseClient,
  usePMusicStore,
  type LibraryCategoryTab,
  type SearchScopeTab,
} from '../store/usePMusicStore.ts';
import {
  buildPlaylistShareUrl,
  publishOrUpdateSharedPlaylistLink,
  searchProfilesByUsername,
} from '../services/social-service.ts';
import { UserAvatar } from './UserAvatar.tsx';
import { LiquidHeartIcon } from './LiquidHeartIcon.tsx';
import { AnimatedDownloadIcon } from './AnimatedDownloadIcon.tsx';
import {
  formatPlaylistDuration,
  generatePlaylistBannerDataUrl,
  generatePlaylistCoverDataUrl,
  resolvePlaylistCoverInfo,
} from '../utils/playlist-artwork.ts';
import { extractCharacteristicImageColor, type RgbTriple } from '../utils/cover-color.ts';
import {
  clearDraggedTrack,
  getDraggedSource,
  readTracksFromDropEvent,
  setDraggedTrack,
  setDraggedTracks,
} from '../utils/track-dnd.ts';
import {
  beginCollectionFreePointerDrag,
  beginTracksFreePointerDrag,
  endFreeTrackDrag,
  hitTestTrackDropTarget,
  startFreeTrackDrag,
  updateFreeTrackDrag,
} from '../utils/free-track-drag.ts';
import { ArtistLinks } from './ArtistLinks.tsx';
import { DailyMixHeroBanner } from './DailyMixHeroBanner.tsx';
import { LinerDailyMixCard } from './LinerDailyMixCard.tsx';
import { PlaylistCoverArt } from './PlaylistCoverArt.tsx';
import { getMiddleClickQueueProps } from '../utils/middle-click-queue.ts';
import { VirtualizedTrackList, isListRecentlyScrolling } from './VirtualizedTrackList.tsx';
import {
  registerVisibleCollection,
  registerVisibleTrack,
  type SelectableCollectionItem,
} from './TrackMarqueeSelector.tsx';
import { FriendProfileView } from './FriendProfileView.tsx';
import { TrackArtwork } from './TrackArtwork.tsx';
import { SwipeableTrackRow } from './SwipeableTrackRow.tsx';
import { RoundedPauseIcon, RoundedPlayIcon } from './TransportIcons.tsx';
import { getLowResPreviewUrl, optimizeArtworkUrl } from '../utils/image-opt.ts';
import { formatCompactArtistListeners } from '../utils/artist-listeners.ts';
import { buildSearchHomeRecommendations } from '../utils/instant-search.ts';
import { useRotatingSearchPlaceholder } from '../utils/search-placeholders.ts';
import { syncNativeSystemBars } from '../utils/system-bars.ts';
import {
  canonicalizeBannerCoverUrls,
  prewarmDailyMixBannersInBackground,
} from '../utils/daily-mix-banner-cache.ts';

const SPANISH_SHORT_MONTHS = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

export function formatSpanishReleaseDate(
  iso?: string | null,
  fallbackYear?: number | null
): string {
  const raw = (iso ?? '').trim();
  const fullMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (fullMatch) {
    const year = Number.parseInt(fullMatch[1]!, 10);
    const month = Number.parseInt(fullMatch[2]!, 10);
    const day = Number.parseInt(fullMatch[3]!, 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${day} ${SPANISH_SHORT_MONTHS[month - 1]} ${year}`;
    }
  }
  const yearMatch = raw.match(/^(\d{4})$/);
  if (yearMatch) return yearMatch[1]!;
  if (typeof fallbackYear === 'number' && Number.isFinite(fallbackYear) && fallbackYear > 0) {
    return String(fallbackYear);
  }
  return '';
}

const PLAYLIST_SORT_OPTIONS: ReadonlyArray<{
  id: PlaylistSortMode;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'custom', label: 'Orden personalizado', shortLabel: 'Manual', icon: ListOrdered },
  { id: 'recent', label: 'Más recientes', shortLabel: 'Recientes', icon: Clock },
  { id: 'title', label: 'Título (A–Z)', shortLabel: 'Título', icon: ArrowDownAZ },
  { id: 'artist', label: 'Artista', shortLabel: 'Artista', icon: User },
  { id: 'duration', label: 'Duración', shortLabel: 'Duración', icon: Timer },
];

export const PlaylistSortControl: React.FC<{
  mode: PlaylistSortMode;
  onChange: (next: PlaylistSortMode) => void;
}> = ({ mode, onChange }) => {
  const showToast = usePMusicStore((s) => s.showToast);
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeIdx = Math.max(
    0,
    PLAYLIST_SORT_OPTIONS.findIndex((opt) => opt.id === mode)
  );
  const activeOpt = PLAYLIST_SORT_OPTIONS[activeIdx] ?? PLAYLIST_SORT_OPTIONS[0]!;
  const ActiveIcon = activeOpt.icon;

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const handleMobileCycle = () => {
    const nextOpt = PLAYLIST_SORT_OPTIONS[(activeIdx + 1) % PLAYLIST_SORT_OPTIONS.length]!;
    onChange(nextOpt.id);
    showToast(`Orden: ${nextOpt.label}`);
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      {/* Desktop custom frameless Liner dropdown */}
      <div className="hidden sm:block">
        <button
          type="button"
          data-testid="playlist-sort-select"
          aria-label="Ordenar vista de playlist"
          aria-haspopup="listbox"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((prev) => !prev)}
          className={`pm-pressable inline-flex items-center gap-1.5 bg-transparent px-1 py-1 text-xs font-semibold transition-colors ${
            menuOpen
              ? 'pm-text-primary'
              : 'pm-text-secondary hover:text-[var(--pm-text-primary)]'
          }`}
        >
          <ActiveIcon className="h-3.5 w-3.5 shrink-0 opacity-80" />
          <span>{activeOpt.label}</span>
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 opacity-65 transition-transform duration-150 ${
              menuOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {menuOpen && (
          <div
            role="listbox"
            aria-label="Ordenar vista de playlist"
            data-testid="playlist-sort-menu"
            className="pm-liner-menu pm-hud-dark absolute right-0 top-[calc(100%+6px)] z-40 min-w-[216px] p-1.5 shadow-2xl"
          >
            {PLAYLIST_SORT_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const selected = opt.id === mode;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  data-testid={`playlist-sort-option-${opt.id}`}
                  onClick={() => {
                    onChange(opt.id);
                    setMenuOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-[11px] px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                    selected
                      ? 'bg-white text-black shadow-sm'
                      : 'text-white/85 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{opt.label}</span>
                  </span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Mobile compact single frameless icon button with bottom toast confirmation */}
      <button
        type="button"
        data-testid="playlist-sort-mobile-btn"
        aria-label={`Ordenar vista de playlist: ${activeOpt.label}`}
        title={activeOpt.label}
        onClick={handleMobileCycle}
        className={`pm-icon-btn pm-pressable relative inline-flex h-9 w-9 shrink-0 items-center justify-center sm:hidden ${
          mode !== 'custom' ? '!text-[var(--pm-text-primary)]' : ''
        }`}
      >
        <ActiveIcon className="h-4 w-4 shrink-0" />
        {mode !== 'custom' && (
          <span
            aria-hidden="true"
            className="absolute bottom-1 h-[3px] w-[3px] rounded-full"
            style={{ backgroundColor: 'var(--pm-accent-primary)' }}
          />
        )}
      </button>
    </div>
  );
};

const LINER_MIX_PALETTES = [
  '#FACC15',
  '#A855F7',
  '#FB923C',
  '#3B82F6',
] as const;

export function filterFeaturedAlbums(albums: readonly AlbumSummary[] | undefined | null): AlbumSummary[] {
  if (!albums || albums.length === 0) return [];
  const out: AlbumSummary[] = [];
  const seenIds = new Set<string>();
  const seenTitleArtist = new Set<string>();
  const seenArtistCover = new Set<string>();

  const normText = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const coverSig = (url?: string) => {
    const clean = (url ?? '').trim();
    if (!clean) return '';
    const dz = clean.match(/\/cover\/([a-f0-9]{16,})/i);
    if (dz?.[1]) return `dz:${dz[1].toLowerCase()}`;
    return clean
      .replace(/\?.*$/, '')
      .replace(/\/\d+x\d+(?:-\d+-\d+-\d+-\d+)?(?=\.[a-z]+$)/i, '/_')
      .toLowerCase();
  };

  for (const al of albums) {
    if (!al?.id || !al?.title) continue;
    if (al.recordType === 'single') continue;
    if (typeof al.trackCount === 'number' && al.trackCount > 0 && al.trackCount <= 1) continue;
    const title = al.title.trim();
    if (!title) continue;
    if (
      /\s*[-–—]\s*single\b/i.test(title) ||
      /\(\s*(?:feat\.?|ft\.?|with)\s+[^)]+\)/i.test(title) ||
      /\[\s*(?:feat\.?|ft\.?|with)\s+[^\]]+\]/i.test(title)
    ) {
      continue;
    }

    const artistKey = normText(al.artists?.[0]?.name ?? '');
    const taKey = `${normText(title)}::${artistKey}`;
    const cSig = coverSig(al.thumbnailUrl);
    const acKey = cSig ? `${artistKey}::${cSig}` : '';

    if (seenIds.has(al.id) || seenTitleArtist.has(taKey) || (acKey && seenArtistCover.has(acKey))) {
      continue;
    }
    seenIds.add(al.id);
    seenTitleArtist.add(taKey);
    if (acKey) seenArtistCover.add(acKey);
    out.push(al);
  }
  return out;
}

function formatMixArtistsSubtitle(tracks: readonly Track[], fallback?: string): string {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const t of tracks) {
    for (const a of t.artists ?? []) {
      const name = (a?.name ?? '').trim();
      const key = name.toLowerCase();
      if (!name || seen.has(key)) continue;
      seen.add(key);
      names.push(name);
      if (names.length >= 4) break;
    }
    if (names.length >= 4) break;
  }
  return names.length > 0 ? names.join(', ') : fallback ?? 'pMusic Mixes';
}

const HeroIconAction: React.FC<{
  label: string;
  tooltip?: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  pressed?: boolean;
  activeDot?: boolean;
  activeDotClass?: string;
  badge?: string | null;
  dataTestId?: string;
  className?: string;
  tooltipVariant?: 'dark' | 'surface';
  children: React.ReactNode;
}> = ({
  label,
  tooltip,
  onClick,
  disabled,
  pressed,
  activeDot,
  activeDotClass = 'bg-white',
  badge,
  dataTestId,
  className = '',
  tooltipVariant = 'dark',
  children,
}) => (
  <button
    type="button"
    data-testid={dataTestId}
    aria-label={label}
    title={tooltip ?? label}
    aria-pressed={pressed}
    disabled={disabled}
    onClick={onClick}
    className={`group/act pm-pressable relative inline-flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-lg border-0 bg-transparent transition-transform duration-150 hover:scale-115 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:pointer-events-none disabled:opacity-35 ${className}`}
  >
    {children}
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 translate-y-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold opacity-0 shadow-lg transition-all duration-150 group-hover/act:translate-y-0 group-hover/act:opacity-100 group-focus-visible/act:translate-y-0 group-focus-visible/act:opacity-100 ${
        tooltipVariant === 'surface'
          ? 'pm-elevated border pm-border pm-text-primary'
          : 'bg-black/85 text-white ring-1 ring-white/15'
      }`}
    >
      {tooltip ?? label}
    </span>
    {activeDot && (
      <span
        aria-hidden="true"
        className={`absolute bottom-0.5 h-1.5 w-1.5 rounded-full shadow ${activeDotClass}`}
      />
    )}
    {badge && (
      <span className="absolute -bottom-1 rounded-full bg-black/85 px-1 text-[9px] font-bold text-emerald-300 ring-1 ring-white/15">
        {badge}
      </span>
    )}
  </button>
);

const likedIdsWeakMap = new WeakMap<ReadonlyArray<{ trackId: string }>, Set<string>>();

function getLikedTrackIdSet(likedTracks: ReadonlyArray<{ trackId: string }>): Set<string> {
  let cached = likedIdsWeakMap.get(likedTracks);
  if (!cached) {
    cached = new Set(likedTracks.map((l) => l.trackId));
    likedIdsWeakMap.set(likedTracks, cached);
  }
  return cached;
}

const selectedIdsWeakMap = new WeakMap<readonly string[], Set<string>>();

function getSelectedTrackIdSet(selectedTrackIds: readonly string[]): Set<string> {
  let cached = selectedIdsWeakMap.get(selectedTrackIds);
  if (!cached) {
    cached = new Set(selectedTrackIds);
    selectedIdsWeakMap.set(selectedTrackIds, cached);
  }
  return cached;
}

export const TrackListRow: React.FC<{
  track: Track;
  index?: number;
  queueContext?: Track[];
  playlistId?: string;
  showAddedBy?: boolean;
  onDropReorder?: (fromIndex: number, toIndex: number) => void;
  isPointerDragging?: boolean;
  pointerShiftY?: number;
  hasActivePointerDrag?: boolean;
  onRowPointerDragDown?: (
    e: React.PointerEvent<HTMLElement>,
    index: number,
    track: Track,
    onDragActivated: () => void
  ) => void;
}> = React.memo(
  ({
    track,
    index,
    queueContext,
    playlistId,
    showAddedBy = false,
    onDropReorder,
    isPointerDragging = false,
    pointerShiftY = 0,
    hasActivePointerDrag = false,
    onRowPointerDragDown,
  }) => {
  const {
    isCurrent,
    isPlaying,
    isLiked,
    isSelected,
    hasAnySelection,
    dlStatus,
    isOfflineNetwork,
  } = usePMusicStore(
    useShallow((s) => {
      const cur = s.currentTrack?.id === track.id;
      return {
        isCurrent: cur,
        isPlaying: cur ? s.isPlaying : false,
        isLiked: getLikedTrackIdSet(s.likedTracks).has(track.id),
        isSelected: getSelectedTrackIdSet(s.selectedTrackIds).has(track.id),
        hasAnySelection: s.selectedTrackIds.length > 0,
        dlStatus: s.offlineDownloads[track.id] ?? 'idle',
        isOfflineNetwork: s.isOfflineNetwork,
      };
    })
  );

  const [dragOver, setDragOver] = useState(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchOriginRef = useRef<{ x: number; y: number } | null>(null);
  const suppressTouchClickRef = useRef(false);
  const suppressPointerClickRef = useRef(false);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    };
  }, []);

  const isUnavailableOffline = isOfflineNetwork && dlStatus !== 'downloaded';

  const handleRowPlay = () => {
    const store = usePMusicStore.getState();
    if (isCurrent) {
      void store.togglePlayPause();
    } else {
      if (playlistId) {
        const pl = store.playlists.find((p) => p.id === playlistId);
        if (pl) store.recordPlaylistPlay(pl);
      }
      void store.playTrack(track, queueContext);
    }
  };

  const rowDragStyle: React.CSSProperties | undefined = isPointerDragging
    ? {
        opacity: 0,
        pointerEvents: 'none',
        transition: 'opacity 90ms ease',
      }
    : hasActivePointerDrag
      ? {
          transform: `translate3d(0, ${pointerShiftY}px, 0)`,
          transition: 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
        }
      : undefined;

  return (
    <SwipeableTrackRow
      onSwipeRight={() => usePMusicStore.getState().addToQueue(track)}
      onSwipeLeft={() => usePMusicStore.getState().setAddToPlaylistModalTrack(track)}
      wrapperStyle={rowDragStyle}
    >
      <div
      role="row"
      aria-selected={isSelected}
      data-surface="content"
      data-track-row-id={track.id}
      data-pl-row-idx={typeof index === 'number' ? index : undefined}
      data-track-selected={isSelected ? 'true' : undefined}
      draggable={false}
      onMouseEnter={() => {
        if (!isListRecentlyScrolling()) {
          usePMusicStore.getState().prefetchTrackStream(track);
        }
      }}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && !isListRecentlyScrolling()) {
          usePMusicStore.getState().prefetchTrackStream(track, true);
        }
        if (
          e.pointerType === 'touch' ||
          (e.pointerType && e.pointerType !== 'mouse') ||
          e.button !== 0
        ) {
          return;
        }
        const el = e.target as HTMLElement | null;
        if (el?.closest('.pm-row-actions, a, [role="link"]')) return;
        if (onRowPointerDragDown && typeof index === 'number') {
          onRowPointerDragDown(e, index, track, () => {
            suppressPointerClickRef.current = true;
          });
          return;
        }
        const stNow = usePMusicStore.getState();
        const draggedTracks =
          stNow.selectedTrackIds.includes(track.id) && stNow.selectedTrackItems.length > 1
            ? stNow.selectedTrackItems
            : [track];
        beginTracksFreePointerDrag({
          pointerType: e.pointerType,
          button: e.button,
          clientX: e.clientX,
          clientY: e.clientY,
          tracks: draggedTracks,
          sourcePlaylistId: playlistId,
          onDragActivated: () => {
            suppressPointerClickRef.current = true;
          },
          onDropPlaylist: (plId, trs) => {
            void usePMusicStore.getState().addTracksToPlaylistBatch(plId, trs);
          },
          onDropLiked: (trs) => {
            const likeFn = usePMusicStore.getState().likeTrackIfNeeded;
            for (const tr of trs) void likeFn(tr);
          },
          onDropQueue: (trs) => {
            const stDrop = usePMusicStore.getState();
            for (const tr of trs) stDrop.addToQueue(tr);
            stDrop.showToast(
              trs.length === 1
                ? `«${trs[0]!.title}» añadida a la cola`
                : `${trs.length} canciones añadidas a la cola`
            );
          },
        });
      }}
      onMouseLeave={() => usePMusicStore.getState().cancelPrefetchTrackStream(track.id)}
      onFocus={() => usePMusicStore.getState().prefetchTrackStream(track)}
      onDragStart={(e) => {
        e.stopPropagation();
        const stNow = usePMusicStore.getState();
        if (stNow.selectedTrackIds.includes(track.id) && stNow.selectedTrackItems.length > 1) {
          setDraggedTracks(e, stNow.selectedTrackItems);
          return;
        }
        setDraggedTrack(
          e,
          track,
          playlistId && typeof index === 'number'
            ? { playlistId, index }
            : undefined
        );
      }}
      onDragEnd={() => {
        setDragOver(false);
        clearDraggedTrack();
      }}
      onDragOver={(e) => {
        if (!playlistId || !onDropReorder || typeof index !== 'number') return;
        const src = getDraggedSource();
        if (src && src.playlistId === playlistId && src.index !== index) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          setDragOver(true);
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        if (!playlistId || !onDropReorder || typeof index !== 'number') return;
        const src = getDraggedSource();
        if (src && src.playlistId === playlistId && src.index !== index) {
          e.preventDefault();
          e.stopPropagation();
          setDragOver(false);
          onDropReorder(src.index, index);
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        usePMusicStore.getState().openTrackMenu(track, e.clientX, e.clientY, playlistId);
      }}
      {...getMiddleClickQueueProps(
        () => {
          const stNow = usePMusicStore.getState();
          const batch =
            stNow.selectedTrackIds.includes(track.id) && stNow.selectedTrackItems.length > 1
              ? stNow.selectedTrackItems
              : [track];
          stNow.addTracksToQueue(batch);
        },
        { ignoreInteractiveChild: true }
      )}
      onTouchStart={(e) => {
        if (typeof window === 'undefined' || window.innerWidth >= 768) return;
        const touch = e.touches[0];
        if (!touch) return;
        touchOriginRef.current = { x: touch.clientX, y: touch.clientY };
        suppressTouchClickRef.current = false;
        if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = setTimeout(() => {
          longPressTimerRef.current = null;
          suppressTouchClickRef.current = true;
          try {
            navigator.vibrate?.(12);
          } catch {
            // ignore
          }
          usePMusicStore.getState().openTrackMenu(track, touch.clientX, touch.clientY, playlistId);
        }, 440);
      }}
      onTouchMove={(e) => {
        if (!longPressTimerRef.current || !touchOriginRef.current) return;
        const touch = e.touches[0];
        if (!touch) return;
        const dx = Math.abs(touch.clientX - touchOriginRef.current.x);
        const dy = Math.abs(touch.clientY - touchOriginRef.current.y);
        if (dx > 6 || dy > 6) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
      }}
      onTouchEnd={() => {
        if (longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        if (suppressTouchClickRef.current) {
          setTimeout(() => {
            suppressTouchClickRef.current = false;
          }, 260);
        }
      }}
      onTouchCancel={() => {
        if (longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        suppressTouchClickRef.current = false;
      }}
      onClickCapture={(e) => {
        if (suppressPointerClickRef.current || suppressTouchClickRef.current) {
          e.preventDefault();
          e.stopPropagation();
          suppressPointerClickRef.current = false;
          suppressTouchClickRef.current = false;
          return;
        }
        if (e.ctrlKey || e.metaKey || e.shiftKey) {
          const el = e.target as HTMLElement | null;
          if (el?.closest('.pm-row-actions, [data-row-action="true"]')) return;
          e.preventDefault();
          e.stopPropagation();
          usePMusicStore.getState().selectTrackExplorer(track, queueContext ?? [track], {
            ctrl: e.ctrlKey || e.metaKey,
            shift: e.shiftKey,
            playlistId,
          });
        }
      }}
      className={`group flex h-16 cursor-grab active:cursor-grabbing select-none items-center justify-between gap-3 overflow-hidden rounded-[10px] px-2.5 transition-colors ${
        isSelected
          ? 'bg-white/[0.14] hover:bg-white/[0.20]'
          : isCurrent
            ? 'pm-hover pm-active-row'
            : 'pm-hover'
      } ${isUnavailableOffline ? 'opacity-45' : ''} ${dragOver ? 'shadow-[inset_0_2px_0_0_rgba(255,255,255,0.65)] pm-active-row' : ''}`}
    >
      <div
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3"
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey) {
            e.preventDefault();
            usePMusicStore.getState().selectTrackExplorer(track, queueContext ?? [track], {
              ctrl: e.ctrlKey || e.metaKey,
              shift: e.shiftKey,
              playlistId,
            });
            return;
          }
          const el = e.target as HTMLElement | null;
          if (el?.closest('button, a, [role="link"]')) return;
          if (hasAnySelection) {
            usePMusicStore.getState().clearTrackSelection();
            return;
          }
          handleRowPlay();
        }}
      >
        <button
          type="button"
          aria-label={`Reproducir ${track.title}`}
          onClick={handleRowPlay}
          className="pm-elevated relative h-11 w-11 shrink-0 overflow-hidden rounded-[8px]"
        >
          <TrackArtwork
            trackId={track.id}
            src={track.thumbnailUrl}
            title={track.title}
            artistName={track.artists[0]?.name}
            artistId={track.artists[0]?.id}
            alt={track.title}
            variant="list"
            draggable={false}
            imgClassName="pointer-events-none h-full w-full select-none object-cover"
          />
          <span
            className={`absolute inset-0 flex items-center justify-center bg-black/55 text-white transition-opacity ${
              isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            {isCurrent && isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 translate-x-[1px] fill-current" />
            )}
          </span>
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleRowPlay}
              className={`pm-text-btn truncate text-left text-[14px] leading-[1.2] hover:underline pm-text-primary ${
                isCurrent ? 'font-bold' : 'font-medium'
              }`}
            >
              {track.title}
            </button>
            {track.isExplicit && (
              <span
                aria-label="Explícita"
                className="inline-flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[3px] bg-[var(--pm-text-secondary)]/20 text-[9px] font-extrabold leading-none pm-text-secondary"
              >
                E
              </span>
            )}
          </div>
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5 overflow-hidden text-[12.5px] leading-[1.2] pm-text-secondary">
            <ArtistLinks
              artists={track.artists}
              disableOnMobile
              className="min-w-0 shrink-0 max-w-[70%] !py-0 !leading-[1.2]"
              linkClassName="hover:underline hover:text-[var(--pm-text-primary)]"
            />
            {track.album && (
              <span className="hidden min-w-0 flex-1 truncate leading-[1.2] pm-text-tertiary lg:inline-flex lg:items-center lg:gap-1">
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  data-testid="track-row-album-link"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (track.album?.id) {
                      void usePMusicStore.getState().openAlbumDetail(track.album.id, {
                        title: track.album.name,
                        artist: track.artists[0]?.name,
                        thumbnailUrl: track.thumbnailHighUrl || track.thumbnailUrl,
                      });
                    }
                  }}
                  onMouseEnter={() => {
                    if (track.album?.id && !isListRecentlyScrolling()) {
                      void usePMusicStore.getState().prefetchAlbumDetail(track.album.id, {
                        title: track.album.name,
                        artist: track.artists[0]?.name,
                        thumbnailUrl: track.thumbnailHighUrl || track.thumbnailUrl,
                      });
                    }
                  }}
                  className="pm-pressable max-w-full truncate text-left transition-colors hover:text-[var(--pm-text-primary)] hover:underline"
                >
                  {track.album.name}
                </button>
              </span>
            )}
          </div>
        </div>
      </div>

      {showAddedBy && track.addedBy?.displayName && (
        <span
          data-testid="track-added-by-pill"
          className="hidden shrink-0 self-center items-center gap-1.5 rounded-full bg-[var(--pm-hover-tint)] px-2.5 py-1 text-[11px] font-semibold pm-text-secondary sm:inline-flex"
        >
          <UserAvatar
            src={track.addedBy.avatarUrl}
            name={track.addedBy.displayName}
            size="xs"
          />
          <span className="max-w-[110px] truncate">{track.addedBy.displayName}</span>
        </span>
      )}

      <div className="pm-row-actions flex items-center gap-0.5 sm:gap-1">
        <button
          type="button"
          aria-label={`Añadir ${track.title} a la cola`}
          onClick={() => usePMusicStore.getState().addToQueue(track)}
          className="hidden items-center justify-center rounded-full p-2 pm-text-tertiary opacity-0 transition-opacity hover:bg-[var(--pm-hover-tint)] hover:text-[var(--pm-text-primary)] group-hover:opacity-100 focus-visible:opacity-100 sm:flex"
        >
          <ListPlus className="h-4 w-4" />
        </button>

        <button
          type="button"
          aria-label={
            isLiked
              ? `Quitar ${track.title} de Me gusta`
              : `Añadir ${track.title} a Me gusta`
          }
          aria-pressed={isLiked}
          onClick={() => void usePMusicStore.getState().toggleLike(track)}
          className={`pm-pressable flex items-center justify-center rounded-full p-2 transition-colors ${
            isLiked
              ? 'pm-text-primary'
              : 'pm-text-tertiary hover:bg-[var(--pm-hover-tint)] hover:text-[var(--pm-text-primary)]'
          }`}
        >
          <LiquidHeartIcon liked={isLiked} className="h-4 w-4" />
        </button>

        <button
          type="button"
          aria-label={
            dlStatus === 'downloaded'
              ? `${track.title} descargada offline`
              : `Descargar ${track.title} offline`
          }
          onClick={() => void usePMusicStore.getState().downloadTrackOffline(track)}
          className={`${
            dlStatus === 'downloaded' || dlStatus === 'downloading' ? 'flex' : 'hidden md:flex'
          } pm-pressable items-center justify-center rounded-full p-2 pm-text-tertiary hover:bg-[var(--pm-hover-tint)] hover:text-[var(--pm-text-primary)]`}
        >
          <AnimatedDownloadIcon status={dlStatus} size="sm" />
        </button>

        {playlistId && (
          <button
            type="button"
            aria-label={`Quitar ${track.title} de esta playlist`}
            onClick={() => void usePMusicStore.getState().removeTrackFromPlaylist(playlistId, track.id)}
            className="hidden items-center justify-center rounded-full p-2 pm-text-tertiary opacity-0 transition-opacity hover:bg-rose-500/15 hover:text-rose-500 group-hover:opacity-100 focus-visible:opacity-100 sm:flex"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}

        <button
          type="button"
          aria-label={`Más opciones para ${track.title}`}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            usePMusicStore.getState().openTrackMenu(track, rect.left - 180, rect.bottom + 6, playlistId);
          }}
          className="flex items-center justify-center rounded-full p-2 pm-text-tertiary opacity-100 transition-opacity hover:bg-[var(--pm-hover-tint)] hover:text-[var(--pm-text-primary)] sm:opacity-70 sm:group-hover:opacity-100"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>

        <span className="tabular-nums w-11 text-right text-[12px] font-medium pm-text-tertiary">
          {formatDurationSec(track.durationSec)}
        </span>
      </div>
    </div>
    </SwipeableTrackRow>
  );
});
TrackListRow.displayName = 'TrackListRow';

const CoverCard: React.FC<{
  image: string;
  title: string;
  subtitle?: string;
  subtitleNode?: React.ReactNode;
  badge?: string;
  round?: boolean;
  frameless?: boolean;
  dragTrack?: Track;
  selectableCollection?: SelectableCollectionItem;
  fullWidth?: boolean;
  onOpen: () => void;
  onPlay?: () => void;
  onPrefetch?: () => void;
}> = React.memo(({
  image,
  title,
  subtitle,
  subtitleNode,
  badge,
  round,
  frameless,
  dragTrack,
  selectableCollection,
  fullWidth,
  onOpen,
  onPlay,
  onPrefetch,
}) => {
  const {
    openTrackMenu,
    openCollectionMenu,
    resolveCollectionTracks,
    addTracksToPlaylistBatch,
    likeTrackIfNeeded,
    addToQueue,
    showToast,
    prefetchTrackStream,
    cancelPrefetchTrackStream,
  } = usePMusicStore(
    useShallow((s) => ({
      openTrackMenu: s.openTrackMenu,
      openCollectionMenu: s.openCollectionMenu,
      resolveCollectionTracks: s.resolveCollectionTracks,
      addTracksToPlaylistBatch: s.addTracksToPlaylistBatch,
      likeTrackIfNeeded: s.likeTrackIfNeeded,
      addToQueue: s.addToQueue,
      showToast: s.showToast,
      prefetchTrackStream: s.prefetchTrackStream,
      cancelPrefetchTrackStream: s.cancelPrefetchTrackStream,
    }))
  );
  const suppressCardClickRef = useRef(false);
  if (dragTrack) registerVisibleTrack(dragTrack);
  if (selectableCollection) registerVisibleCollection(selectableCollection);
  const isCardSelected = usePMusicStore(
    (s) =>
      (dragTrack ? s.selectedTrackIds.includes(dragTrack.id) : false) ||
      (selectableCollection
        ? s.selectedCollections.some((c) => c.key === selectableCollection.key)
        : false)
  );

  return (
    <article
      data-surface="content"
      data-track-row-id={dragTrack?.id}
      data-collection-select-key={selectableCollection?.key}
      draggable={false}
      onMouseEnter={() => {
        if (onPrefetch) onPrefetch();
        if (dragTrack) prefetchTrackStream(dragTrack);
      }}
      onMouseLeave={() => {
        if (dragTrack) cancelPrefetchTrackStream(dragTrack.id);
      }}
      onFocus={() => {
        if (onPrefetch) onPrefetch();
        if (dragTrack) prefetchTrackStream(dragTrack);
      }}
      onPointerDown={(e) => {
        const el = e.target as HTMLElement | null;
        if (el?.closest('a, [role="link"]')) return;
        if (selectableCollection) {
          beginCollectionFreePointerDrag({
            pointerType: e.pointerType,
            button: e.button,
            clientX: e.clientX,
            clientY: e.clientY,
            collection: selectableCollection,
            subtitle: selectableCollection.artist ?? subtitle,
            thumbnailUrl: selectableCollection.thumbnailUrl ?? image,
            onDragActivated: () => {
              suppressCardClickRef.current = true;
            },
            resolveTracks: resolveCollectionTracks,
            onDropPlaylist: (plId, trs) => {
              void addTracksToPlaylistBatch(plId, trs);
            },
            onDropLiked: (trs) => {
              for (const tr of trs) void likeTrackIfNeeded(tr);
            },
            onDropQueue: (trs) => {
              for (const tr of trs) addToQueue(tr);
              showToast(`${trs.length} canciones de «${title}» añadidas a la cola`);
            },
          });
          return;
        }
        if (dragTrack) {
          beginTracksFreePointerDrag({
            pointerType: e.pointerType,
            button: e.button,
            clientX: e.clientX,
            clientY: e.clientY,
            tracks: [dragTrack],
            onDragActivated: () => {
              suppressCardClickRef.current = true;
            },
            onDropPlaylist: (plId, trs) => {
              void addTracksToPlaylistBatch(plId, trs);
            },
            onDropLiked: (trs) => {
              for (const tr of trs) void likeTrackIfNeeded(tr);
            },
            onDropQueue: (trs) => {
              for (const tr of trs) addToQueue(tr);
              showToast(`«${dragTrack.title}» añadida a la cola`);
            },
          });
        }
      }}
      onClickCapture={(e) => {
        if (suppressCardClickRef.current) {
          e.preventDefault();
          e.stopPropagation();
          suppressCardClickRef.current = false;
        }
      }}
      onContextMenu={(e) => {
        if (selectableCollection) {
          e.preventDefault();
          openCollectionMenu(selectableCollection, e.clientX, e.clientY);
          return;
        }
        if (dragTrack) {
          e.preventDefault();
          openTrackMenu(dragTrack, e.clientX, e.clientY);
        }
      }}
      {...(selectableCollection || dragTrack
        ? getMiddleClickQueueProps(
            () => {
              const stNow = usePMusicStore.getState();
              if (selectableCollection) {
                void stNow.enqueueCollectionItem(selectableCollection);
              } else if (dragTrack) {
                stNow.addTracksToQueue([dragTrack]);
              }
            },
            { ignoreInteractiveChild: true }
          )
        : {})}
      className={`pm-cover-card pm-card-lift group select-none ${
        frameless
          ? 'bg-transparent p-0'
          : 'pm-surface-card rounded-[14px] p-2 sm:rounded-[12px] sm:p-2.5'
      } ${isCardSelected ? 'ring-2 ring-white/85 bg-white/[0.12]' : ''} ${
        fullWidth
          ? 'w-full'
          : frameless
            ? 'w-[148px] shrink-0 snap-start sm:w-[170px] md:w-[184px]'
            : 'w-[136px] shrink-0 snap-start sm:w-[158px] md:w-[174px]'
      }`}
    >
      <div className="relative">
        <button
          type="button"
          aria-label={`Abrir ${title}`}
          onClick={onOpen}
          className={`relative block aspect-square w-full overflow-hidden text-left shadow-[0_10px_24px_rgba(0,0,0,0.42)] ${
            round
              ? 'rounded-full'
              : frameless
                ? 'rounded-[12px]'
                : 'rounded-[12px] sm:rounded-[8px]'
          }`}
        >
          {dragTrack ? (
            <TrackArtwork
              trackId={dragTrack.id}
              src={image}
              title={title}
              artistName={dragTrack.artists?.[0]?.name}
              artistId={dragTrack.artists?.[0]?.id}
              alt={title}
              variant="card"
              imgClassName={`h-full w-full object-cover ${
                round ? 'object-[50%_20%]' : ''
              }`}
            />
          ) : (
            <img
              src={optimizeArtworkUrl(image, round ? 'avatar' : 'card')}
              alt={title}
              loading="lazy"
              decoding="async"
              fetchPriority="low"
              className={`h-full w-full bg-[var(--pm-bg-elevated)] object-cover ${
                round ? 'object-[50%_20%]' : ''
              }`}
            />
          )}
        </button>
        {badge && (
          <span className="pointer-events-none absolute top-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white">
            {badge}
          </span>
        )}
        {isCardSelected && (
          <span className="pointer-events-none absolute top-2 right-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#070709] shadow-lg">
            <Check className="h-3.5 w-3.5 stroke-[3]" />
          </span>
        )}
      </div>
      <div className={`mt-2 space-y-0.5 sm:mt-2.5 ${round ? 'text-center' : ''}`}>
        <button
          type="button"
          onClick={onOpen}
          className="pm-text-btn block w-full text-left text-[13px] font-semibold leading-[1.24] pm-text-primary hover:underline sm:text-[14px]"
        >
          <span className={`line-clamp-2 ${round ? 'text-center' : ''}`}>{title}</span>
        </button>
        {subtitleNode ? (
          <div className="truncate text-[12px] leading-[1.25] pm-text-secondary">
            {subtitleNode}
          </div>
        ) : subtitle ? (
          <div className="line-clamp-2 text-[12px] leading-[1.25] pm-text-tertiary">
            {subtitle}
          </div>
        ) : null}
      </div>
    </article>
  );
});
CoverCard.displayName = 'CoverCard';

const CarouselSection: React.FC<{
  title: string;
  titleLead?: string;
  titleAccent?: string;
  subtitle?: string;
  children: React.ReactNode;
}> = ({ title, titleLead, titleAccent, subtitle, children }) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollerRef.current) {
      scrollerRef.current.scrollLeft = 0;
    }
  }, [title]);

  const scrollByDir = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 520, behavior: 'smooth' });
  };

  return (
    <section className="space-y-2.5 sm:space-y-3">
      <div className="flex items-end justify-between gap-2 sm:gap-3">
        <div className="min-w-0">
          {titleLead && titleAccent ? (
            <h2 className="pm-liner-heading text-[20px] sm:text-[23px] md:text-[25px]">
              {titleLead}{' '}
              <span className="pm-liner-heading-accent">{titleAccent}</span>
            </h2>
          ) : (
            <h2 className="text-[18px] font-bold tracking-tight pm-text-primary sm:text-[20px] md:text-[22px]">
              {title}
            </h2>
          )}
          {subtitle && (
            <p className="mt-0.5 line-clamp-1 text-[11.5px] sm:text-[12.5px] pm-text-tertiary">
              {subtitle}
            </p>
          )}
        </div>
        <div className="hidden items-center gap-1 sm:flex">
          <button
            type="button"
            aria-label={`Desplazar ${title} a la izquierda`}
            onClick={() => scrollByDir(-1)}
            className="pm-icon-btn inline-flex h-8 w-8 items-center justify-center"
          >
            <ChevronLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
          </button>
          <button
            type="button"
            aria-label={`Desplazar ${title} a la derecha`}
            onClick={() => scrollByDir(1)}
            className="pm-icon-btn inline-flex h-8 w-8 items-center justify-center"
          >
            <ChevronRight className="h-[18px] w-[18px]" strokeWidth={1.9} />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="pm-no-scrollbar -mx-2.5 flex snap-x scroll-pl-2.5 gap-3 overflow-x-auto px-2.5 py-1 sm:mx-0 sm:scroll-pl-1 sm:gap-4 sm:px-1 sm:py-2"
      >
        {children}
      </div>
    </section>
  );
};

interface HeroMoreMenuState {
  id: string;
  top: number;
  right: number;
  tracks: Track[];
  title: string;
  playlistId: string;
}

const HeroMorePortalMenu: React.FC<{
  menu: HeroMoreMenuState | null;
  playlists: ReadonlyArray<{ id: string; name: string; tracks: Track[] }>;
  onClose: () => void;
  onShufflePlay: (tracks: Track[]) => void;
  onPlayNext: (tracks: Track[]) => void;
  onAddToQueue: (tracks: Track[]) => void;
  onAddToExistingPlaylist: (playlistId: string, playlistName: string, tracks: Track[]) => void;
  onSaveAsPlaylist: (title: string, tracks: Track[]) => void;
  onLikeAll: (tracks: Track[]) => void;
  onDownloadAll: (playlistId: string, tracks: Track[], title: string) => void;
}> = ({
  menu,
  playlists,
  onClose,
  onShufflePlay,
  onPlayNext,
  onAddToQueue,
  onAddToExistingPlaylist,
  onSaveAsPlaylist,
  onLikeAll,
  onDownloadAll,
}) => {
  const [isMobileSheet, setIsMobileSheet] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [playlistPickerOpen, setPlaylistPickerOpen] = useState(false);

  useEffect(() => {
    setPlaylistPickerOpen(false);
  }, [menu?.id]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsMobileSheet(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu, onClose]);

  if (!menu || typeof document === 'undefined') return null;

  const itemBtnCls = isMobileSheet
    ? 'pm-liner-menu-item flex w-full items-center gap-3 px-3 py-3 text-left text-[14px] font-medium'
    : 'pm-liner-menu-item flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium';

  return createPortal(
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
        className={`fixed inset-0 z-[9998] ${isMobileSheet ? 'bg-black/60' : ''}`}
      />
      <div
        role="menu"
        data-testid="hero-more-portal-menu"
        aria-label={`Opciones de ${menu.title}`}
        style={
          isMobileSheet
            ? undefined
            : {
                top: menu.top,
                right: menu.right,
                width: 268,
              }
        }
        className={
          isMobileSheet
            ? 'pm-liner-menu pm-bottom-sheet-enter fixed inset-x-0 bottom-0 z-[9999] max-h-[84dvh] space-y-1 overflow-y-auto !rounded-b-none !rounded-t-[24px] px-4 pt-3 pb-[max(1.5rem,var(--pm-safe-bottom,env(safe-area-inset-bottom)))] pm-no-scrollbar'
            : 'pm-liner-menu pm-menu-pop fixed z-[9999] max-h-[80dvh] space-y-0.5 overflow-y-auto p-1.5 pm-no-scrollbar'
        }
      >
        {isMobileSheet && (
          <>
            <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-[var(--pm-text-tertiary)] opacity-45" />
            <div className="mb-1.5 truncate px-2 pb-2 text-sm font-bold pm-text-primary">
              {menu.title}
            </div>
          </>
        )}

        <button
          type="button"
          role="menuitem"
          data-testid="hero-more-add-to-playlist"
          onClick={() => setPlaylistPickerOpen((v) => !v)}
          className={`${itemBtnCls} justify-between`}
        >
          <span className="flex items-center gap-2.5">
            <ListPlus className="h-4 w-4 opacity-75" />
            <span>Añadir a playlist</span>
          </span>
          <ChevronRight
            className={`h-3.5 w-3.5 opacity-60 transition-transform ${
              playlistPickerOpen ? 'rotate-90' : ''
            }`}
          />
        </button>

        {playlistPickerOpen && (
          <div className="mx-1.5 mb-1 max-h-48 space-y-0.5 overflow-y-auto rounded-[10px] bg-[var(--pm-bg-input)] p-1 pm-no-scrollbar">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                if (menu.tracks.length > 0) onSaveAsPlaylist(menu.title, menu.tracks);
              }}
              className="pm-liner-menu-item flex w-full items-center gap-2 px-2.5 py-2 text-left text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-500" />
              <span>Crear nueva playlist</span>
            </button>
            {playlists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  if (menu.tracks.length > 0) {
                    onAddToExistingPlaylist(pl.id, pl.name, menu.tracks);
                  }
                }}
                className="pm-liner-menu-item flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs font-medium"
              >
                <span className="truncate">{pl.name}</span>
                <span className="tabular-nums shrink-0 text-[10.5px] pm-text-tertiary">
                  {pl.tracks.length}
                </span>
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          role="menuitem"
          data-testid="hero-more-play-next"
          onClick={() => {
            onClose();
            if (menu.tracks.length > 0) onPlayNext(menu.tracks);
          }}
          className={itemBtnCls}
        >
          <ListOrdered className="h-4 w-4 opacity-75" />
          <span>Reproducir a continuación</span>
        </button>

        <button
          type="button"
          role="menuitem"
          data-testid="hero-more-add-queue"
          onClick={() => {
            onClose();
            if (menu.tracks.length > 0) onAddToQueue(menu.tracks);
          }}
          className={itemBtnCls}
        >
          <ListMusic className="h-4 w-4 opacity-75" />
          <span>Añadir a la cola</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            if (menu.tracks.length > 0) onShufflePlay(menu.tracks);
          }}
          className={itemBtnCls}
        >
          <Shuffle className="h-4 w-4 opacity-75" />
          <span>Reproducir en aleatorio</span>
        </button>

        <button
          type="button"
          role="menuitem"
          data-testid="hero-more-like-all"
          onClick={() => {
            onClose();
            if (menu.tracks.length > 0) onLikeAll(menu.tracks);
          }}
          className={itemBtnCls}
        >
          <Heart className="h-4 w-4 text-rose-400" />
          <span>Guardar todas en Me gusta</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            if (menu.tracks.length > 0) onSaveAsPlaylist(menu.title, menu.tracks);
          }}
          className={itemBtnCls}
        >
          <Plus className="h-4 w-4 text-emerald-400" />
          <span>Guardar como playlist propia</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            if (menu.tracks.length > 0) onDownloadAll(menu.playlistId, menu.tracks, menu.title);
          }}
          className={itemBtnCls}
        >
          <Download className="h-4 w-4 opacity-75" />
          <span>Descargar offline</span>
        </button>
      </div>
    </>,
    document.body
  );
};

export const DetailViewPanel: React.FC = React.memo(() => {
  const {
    activeDetailView,
    nowPlayingOpen,
    themeId,
    currentTrack,
    isPlaying,
    shuffleEnabled,
    alwaysShuffle,
    djMode,
    playlists,
    sharedPlaylists,
    friends,
    likedTracks,
    favoriteArtists,
    dismissedPlaylistRecs,
    playlistAppearances,
    offlineDownloads,
    playlistDownloadProgress,
    authState,
    userProfile,
    playTrack,
    playCollection,
    togglePlayPause,
    playArtistShuffled,
    toggleFavoriteArtist,
    isArtistFavorite,
    setPlaylistShareMetadata,
    togglePlaylistCollaborative,
    inviteFriendToPlaylist,
    addTrackToCollaborativePlaylist,
    removeTrackFromCollaborativePlaylist,
    toggleDjMode,
    startTrackRadio,
    renamePlaylist,
    openPlaylistContextMenu,
    openPlaylistAppearanceModal,
    downloadPlaylistOffline,
    cancelPlaylistDownload,
    createPlaylist,
    addTrackToPlaylist,
    addTracksToPlaylistBatch,
    likeTrackIfNeeded,
    addToQueue,
    insertTracksIntoQueueAt,
    queueIndex,
    removePlaylistDuplicates,
    removePlaylistTrackIndices,
    reorderPlaylistTrack,
    reorderPlaylistTracksBlock,
    searchTracksForPlaylist,
    dismissPlaylistRecommendation,
    fetchPlaylistRecommendations,
    openAlbumDetail,
    prefetchAlbumDetail,
    openArtistDetail,
    prefetchArtistDetail,
    openLocalPlaylistDetail,
    openEditorialMixDetail,
    recordPlaylistPlay,
    albumTrackCountById,
    showToast,
  } = usePMusicStore(
    useShallow((s) => ({
      activeDetailView: s.activeDetailView,
      albumTrackCountById: s.albumTrackCountById,
      nowPlayingOpen: s.nowPlayingOpen,
      themeId: s.themeId,
      currentTrack: s.currentTrack,
      isPlaying: s.isPlaying,
      shuffleEnabled: s.shuffleEnabled,
      alwaysShuffle: s.alwaysShuffle,
      djMode: s.djMode,
      playlists: s.playlists,
      sharedPlaylists: s.sharedPlaylists,
      friends: s.friends,
      likedTracks: s.likedTracks,
      favoriteArtists: s.favoriteArtists,
      dismissedPlaylistRecs: s.dismissedPlaylistRecs,
      playlistAppearances: s.playlistAppearances,
      offlineDownloads: s.offlineDownloads,
      playlistDownloadProgress: s.playlistDownloadProgress,
      authState: s.authState,
      userProfile: s.userProfile,
      playTrack: s.playTrack,
      playCollection: s.playCollection,
      togglePlayPause: s.togglePlayPause,
      playArtistShuffled: s.playArtistShuffled,
      toggleFavoriteArtist: s.toggleFavoriteArtist,
      isArtistFavorite: s.isArtistFavorite,
      setPlaylistShareMetadata: s.setPlaylistShareMetadata,
      togglePlaylistCollaborative: s.togglePlaylistCollaborative,
      inviteFriendToPlaylist: s.inviteFriendToPlaylist,
      addTrackToCollaborativePlaylist: s.addTrackToCollaborativePlaylist,
      removeTrackFromCollaborativePlaylist: s.removeTrackFromCollaborativePlaylist,
      toggleDjMode: s.toggleDjMode,
      startTrackRadio: s.startTrackRadio,
      renamePlaylist: s.renamePlaylist,
      openPlaylistContextMenu: s.openPlaylistContextMenu,
      openPlaylistAppearanceModal: s.openPlaylistAppearanceModal,
      downloadPlaylistOffline: s.downloadPlaylistOffline,
      cancelPlaylistDownload: s.cancelPlaylistDownload,
      createPlaylist: s.createPlaylist,
      addTrackToPlaylist: s.addTrackToPlaylist,
      addTracksToPlaylistBatch: s.addTracksToPlaylistBatch,
      likeTrackIfNeeded: s.likeTrackIfNeeded,
      addToQueue: s.addToQueue,
      insertTracksIntoQueueAt: s.insertTracksIntoQueueAt,
      queueIndex: s.queueIndex,
      removePlaylistDuplicates: s.removePlaylistDuplicates,
      removePlaylistTrackIndices: s.removePlaylistTrackIndices,
      reorderPlaylistTrack: s.reorderPlaylistTrack,
      reorderPlaylistTracksBlock: s.reorderPlaylistTracksBlock,
      searchTracksForPlaylist: s.searchTracksForPlaylist,
      dismissPlaylistRecommendation: s.dismissPlaylistRecommendation,
      fetchPlaylistRecommendations: s.fetchPlaylistRecommendations,
      openAlbumDetail: s.openAlbumDetail,
      prefetchAlbumDetail: s.prefetchAlbumDetail,
      openArtistDetail: s.openArtistDetail,
      prefetchArtistDetail: s.prefetchArtistDetail,
      openLocalPlaylistDetail: s.openLocalPlaylistDetail,
      openEditorialMixDetail: s.openEditorialMixDetail,
      recordPlaylistPlay: s.recordPlaylistPlay,
      showToast: s.showToast,
    }))
  );

  const [isEditingName, setIsEditingName] = useState(false);
  const [editingName, setEditingName] = useState('');
  const [collabModalOpen, setCollabModalOpen] = useState(false);
  const [collabUserQuery, setCollabUserQuery] = useState('');
  const [collabUserHits, setCollabUserHits] = useState<UserProfile[]>([]);
  const [searchingCollabUsers, setSearchingCollabUsers] = useState(false);
  const [addFinderOverride, setAddFinderOverride] = useState<boolean | null>(null);
  const [heroMoreMenu, setHeroMoreMenu] = useState<HeroMoreMenuState | null>(null);
  const [playlistDropActive, setPlaylistDropActive] = useState(false);
  const [playlistFilterQuery, setPlaylistFilterQuery] = useState('');
  const [playlistSortMode, setPlaylistSortMode] = useState<PlaylistSortMode>('custom');
  const [addSearchQuery, setAddSearchQuery] = useState('');
  const [addSearchResults, setAddSearchResults] = useState<Track[]>([]);
  const [isSearchingAdd, setIsSearchingAdd] = useState(false);
  const [recPool, setRecPool] = useState<Track[]>([]);
  const [isLoadingRecs, setIsLoadingRecs] = useState(false);
  const [sessionSkippedIds, setSessionSkippedIds] = useState<string[]>([]);
  const [artistDiscoTab, setArtistDiscoTab] = useState<'all' | 'albums' | 'eps' | 'singles'>('all');
  const [artistDiscoExpanded, setArtistDiscoExpanded] = useState(false);
  const artistDiscoRailRef = useRef<HTMLDivElement | null>(null);
  const [resolvedAppearanceDates, setResolvedAppearanceDates] = useState<Record<string, string>>({});
  const [showAllPopular, setShowAllPopular] = useState(false);
  const [duplicatesModalOpen, setDuplicatesModalOpen] = useState(false);
  const [dupRemoveIndices, setDupRemoveIndices] = useState<number[]>([]);
  const dupScrollRef = useRef<HTMLDivElement | null>(null);
  const heroSectionRef = useRef<HTMLElement | null>(null);
  const [artistStickyVisible, setArtistStickyVisible] = useState(false);
  const [artistHeaderRgb, setArtistHeaderRgb] = useState<RgbTriple | null>(null);
  const [heroCandidateIdx, setHeroCandidateIdx] = useState(0);
  const [heroLoadedUrl, setHeroLoadedUrl] = useState<string | null>(null);
  const [heroBarIsLight, setHeroBarIsLight] = useState<boolean>(false);
  const [heroTintRgb, setHeroTintRgb] = useState<RgbTriple | null>(null);
  const recTrackIdsRef = useRef<{ plId: string; ids: Set<string> }>({
    plId: '',
    ids: new Set(),
  });
  const localPlaylistListRef = useRef<HTMLDivElement | null>(null);
  const [plDragState, setPlDragState] = useState<{
    fromIdx: number;
    draggedIndices: number[];
    totalCount: number;
    targetIdx: number;
    rowHeight: number;
    insideList: boolean;
  } | null>(null);

  const handlePlaylistRowPointerDown = (
    e: React.PointerEvent<HTMLElement>,
    playlistId: string,
    originalIndex: number,
    dragLeadTrack: Track,
    onDragActivated: () => void
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const rowHost = e.currentTarget as HTMLElement;
    const startX = e.clientX;
    const startY = e.clientY;
    let activated = false;
    let targetIdx = originalIndex;
    let insideList = true;
    let rowHeight = 64;
    let scrollTopAtStart = 0;
    let scrollContainer: HTMLElement | null = null;
    let rowMidpoints: Array<{ idx: number; midY: number; height: number }> = [];
    let draggedTracks: Track[] = [dragLeadTrack];
    let draggedIndices: number[] = [originalIndex];
    let totalCountAtStart = 0;

    const beginDrag = (curX: number, curY: number) => {
      if (activated) return;
      activated = true;
      onDragActivated();
      try {
        window.getSelection()?.removeAllRanges();
      } catch {
        // ignore
      }

      const stNow = usePMusicStore.getState();
      const targetPl = stNow.playlists.find((p) => p.id === playlistId);
      totalCountAtStart = targetPl?.tracks.length ?? 0;

      if (stNow.selectedTrackIds.includes(dragLeadTrack.id) && stNow.selectedTrackIds.length > 1 && targetPl) {
        const selectedIdSet = new Set(stNow.selectedTrackIds);
        const resolvedIndices: number[] = [];
        const resolvedTracks: Track[] = [];
        targetPl.tracks.forEach((tr, idx) => {
          if (selectedIdSet.has(tr.id)) {
            resolvedIndices.push(idx);
            resolvedTracks.push(tr);
          }
        });
        if (resolvedIndices.length > 1 && resolvedIndices.includes(originalIndex)) {
          draggedIndices = resolvedIndices;
          // Put the directly grabbed track first on the visual deck while keeping playlist order for remaining tracks
          draggedTracks = [
            dragLeadTrack,
            ...resolvedTracks.filter((tr) => tr.id !== dragLeadTrack.id),
          ];
        } else if (stNow.selectedTrackItems.length > 1) {
          draggedTracks = stNow.selectedTrackItems;
        }
      }

      const rowRect = rowHost.getBoundingClientRect();
      const listHost = localPlaylistListRef.current;
      scrollContainer = listHost?.closest('main') ?? null;
      scrollTopAtStart = scrollContainer?.scrollTop ?? 0;

      if (listHost) {
        const rows = Array.from(listHost.querySelectorAll<HTMLElement>('[data-pl-row-idx]'));
        rowMidpoints = rows
          .map((node) => {
            const idxVal = Number(node.dataset.plRowIdx);
            const r = node.getBoundingClientRect();
            return { idx: idxVal, midY: r.top + r.height * 0.5, height: r.height };
          })
          .filter((item) => Number.isFinite(item.idx))
          .sort((a, b) => a.idx - b.idx);
        const baseH =
          rowMidpoints.find((r) => r.idx === originalIndex)?.height ?? (rowRect.height || 64);
        const adjacentPitch =
          rowMidpoints.length >= 2
            ? Math.abs(rowMidpoints[1]!.midY - rowMidpoints[0]!.midY)
            : baseH + 2;
        rowHeight = adjacentPitch > 0 ? adjacentPitch : baseH + 2;
        if (totalCountAtStart === 0) totalCountAtStart = rowMidpoints.length;
      }

      setPlDragState({
        fromIdx: originalIndex,
        draggedIndices,
        totalCount: totalCountAtStart,
        targetIdx: originalIndex,
        rowHeight,
        insideList: true,
      });
      startFreeTrackDrag({
        tracks: draggedTracks,
        x: curX,
        y: curY,
        sourcePlaylistId: playlistId,
        presentation: 'full-row',
        fullRowWidth: rowRect.width > 0 ? rowRect.width : 560,
        fullRowHeight: rowRect.height > 0 ? rowRect.height : 64,
        anchorOffsetX: rowRect.width > 0 ? curX - rowRect.left : 28,
        anchorOffsetY: rowRect.height > 0 ? curY - rowRect.top : 28,
      });
      document.body.style.cursor = 'grabbing';
    };

    let holdTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      holdTimer = null;
      beginDrag(startX, startY);
    }, 160);

    const onMove = (ev: PointerEvent) => {
      if (!activated) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return;
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        beginDrag(ev.clientX, ev.clientY);
      }
      ev.preventDefault();

      const listHost = localPlaylistListRef.current;
      const listRect = listHost?.getBoundingClientRect();
      const provisionalHit = hitTestTrackDropTarget(ev.clientX, ev.clientY);
      const validExternalPl =
        provisionalHit.playlistId && provisionalHit.playlistId !== playlistId;

      const nextInside =
        !validExternalPl &&
        !provisionalHit.liked &&
        !provisionalHit.queue &&
        Boolean(
          listRect &&
            ev.clientX >= listRect.left - 28 &&
            ev.clientX <= listRect.right + 28 &&
            ev.clientY >= listRect.top - 36 &&
            ev.clientY <= listRect.bottom + 36
        );

      updateFreeTrackDrag(ev.clientX, ev.clientY, playlistId, {
        presentation: nextInside ? 'full-row' : 'compact',
      });

      let nextTarget = originalIndex;
      if (nextInside && rowMidpoints.length > 0) {
        const curScrollTop = scrollContainer?.scrollTop ?? 0;
        const yAdjusted = ev.clientY + (curScrollTop - scrollTopAtStart);
        let bestDist = Infinity;
        for (const r of rowMidpoints) {
          const d = Math.abs(yAdjusted - r.midY);
          if (d < bestDist) {
            bestDist = d;
            nextTarget = r.idx;
          }
        }
      }

      if (nextInside !== insideList || nextTarget !== targetIdx) {
        insideList = nextInside;
        targetIdx = nextTarget;
        setPlDragState({
          fromIdx: originalIndex,
          draggedIndices,
          totalCount: totalCountAtStart,
          targetIdx: insideList ? targetIdx : originalIndex,
          rowHeight,
          insideList,
        });
      }
    };

    const cleanup = (ev?: PointerEvent | Event) => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      if (activated) {
        document.body.style.cursor = '';
        setPlDragState(null);
        endFreeTrackDrag();
        const dropHit =
          ev && 'clientX' in ev && typeof ev.clientX === 'number' && typeof ev.clientY === 'number'
            ? hitTestTrackDropTarget(ev.clientX, ev.clientY)
            : { playlistId: null, playlistName: null, liked: false, queue: false };
        if (dropHit.playlistId && dropHit.playlistId !== playlistId) {
          void addTracksToPlaylistBatch(dropHit.playlistId, draggedTracks);
        } else if (dropHit.liked) {
          const likeFn = usePMusicStore.getState().likeTrackIfNeeded;
          for (const tr of draggedTracks) {
            void likeFn(tr);
          }
        } else if (dropHit.queue) {
          const addQ = usePMusicStore.getState().addToQueue;
          for (const tr of draggedTracks) {
            addQ(tr);
          }
          usePMusicStore.getState().showToast(
            draggedTracks.length === 1
              ? `«${draggedTracks[0]!.title}» añadida a la cola`
              : `${draggedTracks.length} canciones añadidas a la cola`
          );
        } else if (insideList && targetIdx !== originalIndex) {
          if (draggedIndices.length > 1) {
            void reorderPlaylistTracksBlock(playlistId, draggedIndices, targetIdx, originalIndex);
          } else {
            void reorderPlaylistTrack(playlistId, originalIndex, targetIdx);
          }
        }
      }
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', cleanup, { once: true });
    window.addEventListener('pointercancel', cleanup, { once: true });
  };

  const activeArtistDetailId =
    activeDetailView?.kind === 'artist' ? activeDetailView.data.artist.id : null;
  const activeArtistBannerUrl =
    activeDetailView?.kind === 'artist' ? activeDetailView.data.bannerUrl : undefined;
  const activeArtistThumbUrl =
    activeDetailView?.kind === 'artist' ? activeDetailView.data.artist.thumbnailUrl : undefined;

  const activeHeroImageForBars = (() => {
    if (!activeDetailView) return null;
    if (activeDetailView.kind === 'artist') {
      return activeDetailView.data.bannerUrl || activeDetailView.data.artist.thumbnailUrl || null;
    }
    if (activeDetailView.kind === 'album') {
      return (
        activeDetailView.data.album.thumbnailUrl ||
        activeDetailView.data.tracks[0]?.thumbnailHighUrl ||
        activeDetailView.data.tracks[0]?.thumbnailUrl ||
        null
      );
    }
    if (activeDetailView.kind === 'playlist') {
      return (
        activeDetailView.data.playlist.thumbnailUrl ||
        activeDetailView.data.tracks[0]?.thumbnailHighUrl ||
        activeDetailView.data.tracks[0]?.thumbnailUrl ||
        null
      );
    }
    if (activeDetailView.kind === 'local_playlist') {
      const lpl = playlists.find((p) => p.id === activeDetailView.playlistId);
      if (!lpl) return null;
      const app = playlistAppearances[lpl.id];
      const bannerEnabled = app?.bannerEnabled ?? lpl.bannerEnabled ?? true;
      if (!bannerEnabled) return null;
      const banner = app && 'bannerUrl' in app ? app.bannerUrl : lpl.bannerUrl;
      const cover = app && 'coverUrl' in app ? app.coverUrl : lpl.coverUrl;
      return (
        (banner && banner.trim()) ||
        (cover && cover.trim()) ||
        lpl.tracks[0]?.thumbnailHighUrl ||
        lpl.tracks[0]?.thumbnailUrl ||
        null
      );
    }
    if (activeDetailView.kind === 'shared_playlist') {
      const spl = sharedPlaylists.find((p) => p.id === activeDetailView.sharedId);
      if (!spl) return null;
      const app = playlistAppearances[spl.id];
      const bannerEnabled = app?.bannerEnabled ?? true;
      if (!bannerEnabled) return null;
      const banner = app && 'bannerUrl' in app ? app.bannerUrl : undefined;
      const cover = app && 'coverUrl' in app ? app.coverUrl : spl.coverUrl;
      return (
        (banner && banner.trim()) ||
        (cover && cover.trim()) ||
        spl.tracks[0]?.thumbnailHighUrl ||
        spl.tracks[0]?.thumbnailUrl ||
        null
      );
    }
    if (activeDetailView.kind === 'friend_playlist') {
      const fp = activeDetailView.playlist;
      const fpCoverInfo = resolvePlaylistCoverInfo({
        id: fp.id,
        name: fp.name,
        coverUrl: fp.coverUrl,
        tracks: fp.tracks ?? [],
      });
      return fpCoverInfo.url || fpCoverInfo.collageUrls?.[0] || fp.tracks?.[0]?.thumbnailUrl || null;
    }
    return null;
  })();

  useEffect(() => {
    setHeroBarIsLight(false);
    setHeroTintRgb(null);
    if (!activeDetailView || nowPlayingOpen) return;
    const isHeroKind =
      activeDetailView.kind === 'artist' ||
      activeDetailView.kind === 'album' ||
      activeDetailView.kind === 'playlist' ||
      activeDetailView.kind === 'friend_playlist' ||
      activeDetailView.kind === 'local_playlist' ||
      activeDetailView.kind === 'shared_playlist';
    if (!isHeroKind) return;

    const isDailyMixHero =
      activeDetailView.kind === 'playlist' &&
      (activeDetailView.data.playlist.source === 'mix' ||
        activeDetailView.data.playlist.id.startsWith('mix_'));
    const hasVisual = Boolean(activeHeroImageForBars) || isDailyMixHero;
    const fallbackLight = themeId === 'nordic-light';
    syncNativeSystemBars({
      nowPlayingOpen: false,
      isLightBackdrop: false,
      transparentStatusBar: hasVisual,
      isLightStatusBar: hasVisual ? false : fallbackLight,
      themeId,
    });

    if (!activeHeroImageForBars || isDailyMixHero) return;
    let cancelled = false;
    void extractCharacteristicImageColor([optimizeArtworkUrl(activeHeroImageForBars, 'thumb')]).then(
      (rgb) => {
        if (cancelled || !rgb) return;
        setHeroTintRgb(rgb);
        const luma = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
        const isLightHero = luma >= 0.54;
        setHeroBarIsLight(isLightHero);
        if (!nowPlayingOpen) {
          syncNativeSystemBars({
            nowPlayingOpen: false,
            isLightBackdrop: false,
            transparentStatusBar: true,
            isLightStatusBar: isLightHero,
            themeId,
          });
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [activeDetailView?.kind, activeHeroImageForBars, nowPlayingOpen, themeId]);

  const renderCharacteristicHeroBackdrop = (rgb: RgbTriple | null) => {
    const [r, g, b] = rgb ?? [44, 44, 52];
    return (
      <div
        aria-hidden="true"
        data-testid="hero-characteristic-backdrop"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          backgroundImage: `radial-gradient(108% 92% at 16% 10%, rgba(${r}, ${g}, ${b}, 0.94) 0%, rgba(${r}, ${g}, ${b}, 0.44) 52%, transparent 88%), radial-gradient(82% 76% at 88% 14%, rgba(${r}, ${g}, ${b}, 0.52) 0%, transparent 72%), linear-gradient(180deg, rgba(${r}, ${g}, ${b}, 0.72) 0%, color-mix(in srgb, var(--pm-bg-stage) 48%, rgba(${r}, ${g}, ${b}, 0.46)) 58%, var(--pm-bg-stage) 100%)`,
        }}
      />
    );
  };

  useEffect(() => {
    setArtistDiscoTab('all');
    setArtistDiscoExpanded(false);
    setShowAllPopular(false);
    setArtistStickyVisible(false);
    setArtistHeaderRgb(null);
    setHeroCandidateIdx(0);
    setHeroLoadedUrl(null);
  }, [activeArtistDetailId]);

  useEffect(() => {
    setHeroCandidateIdx(0);
    setHeroLoadedUrl(null);
    if (!activeArtistDetailId) return;
    let cancelled = false;
    void extractCharacteristicImageColor([
      optimizeArtworkUrl(activeArtistBannerUrl, 'row'),
      optimizeArtworkUrl(activeArtistThumbUrl, 'row'),
    ]).then((rgb) => {
      if (!cancelled && rgb) setArtistHeaderRgb(rgb);
    });
    return () => {
      cancelled = true;
    };
  }, [activeArtistDetailId, activeArtistBannerUrl, activeArtistThumbUrl]);

  useEffect(() => {
    if (!activeArtistDetailId) return;
    const heroEl = heroSectionRef.current;
    const scrollEl = heroEl?.closest('main') as HTMLElement | null;
    if (!heroEl) return;

    const updateSticky = () => {
      const rect = heroEl.getBoundingClientRect();
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
      if (isMobile) {
        const mobileHdrBottom =
          document.querySelector('[data-testid="mobile-top-header"]')?.getBoundingClientRect()
            .bottom ?? 64;
        setArtistStickyVisible(rect.bottom <= mobileHdrBottom + 18);
      } else if (scrollEl) {
        const mainRect = scrollEl.getBoundingClientRect();
        setArtistStickyVisible(rect.bottom <= mainRect.top + 80);
      }
    };

    updateSticky();
    scrollEl?.addEventListener('scroll', updateSticky, { passive: true });
    window.addEventListener('scroll', updateSticky, { passive: true });
    window.addEventListener('resize', updateSticky, { passive: true });
    return () => {
      scrollEl?.removeEventListener('scroll', updateSticky);
      window.removeEventListener('scroll', updateSticky);
      window.removeEventListener('resize', updateSticky);
    };
  }, [activeArtistDetailId]);

  const activeLocalPlaylistId =
    activeDetailView?.kind === 'local_playlist' ? activeDetailView.playlistId : null;
  const handlePlaylistRowPointerDownRef = useRef(handlePlaylistRowPointerDown);
  handlePlaylistRowPointerDownRef.current = handlePlaylistRowPointerDown;
  const stableLocalRowPointerDown = useCallback(
    (
      ev: React.PointerEvent<HTMLElement>,
      idx: number,
      rowTrack: Track,
      onAct: () => void
    ) => {
      if (!activeLocalPlaylistId) return;
      handlePlaylistRowPointerDownRef.current(ev, activeLocalPlaylistId, idx, rowTrack, onAct);
    },
    [activeLocalPlaylistId]
  );
  const stableLocalRowDropReorder = useCallback(
    (from: number, to: number) => {
      if (!activeLocalPlaylistId) return;
      void reorderPlaylistTrack(activeLocalPlaylistId, from, to);
    },
    [activeLocalPlaylistId, reorderPlaylistTrack]
  );
  const activeSharedPlaylistId =
    activeDetailView?.kind === 'shared_playlist' ? activeDetailView.sharedId : null;
  const activeLocalPlaylist = activeLocalPlaylistId
    ? playlists.find((p) => p.id === activeLocalPlaylistId)
    : undefined;
  const activeSharedPlaylist = activeSharedPlaylistId
    ? sharedPlaylists.find((p) => p.id === activeSharedPlaylistId)
    : undefined;
  const activeLocalTrackIdsKey = (activeLocalPlaylist?.tracks ?? []).map((t) => t.id).join('|');

  const localDupInfo = useMemo(
    () =>
      activeLocalPlaylist
        ? findPlaylistDuplicates(activeLocalPlaylist.tracks)
        : { duplicateCount: 0, duplicateIds: new Set<string>(), duplicateGroups: [] },
    [activeLocalPlaylist]
  );
  const localViewRows = useMemo(
    () =>
      activeLocalPlaylist
        ? filterAndSortPlaylistTracks(activeLocalPlaylist.tracks, playlistFilterQuery, playlistSortMode)
        : [],
    [activeLocalPlaylist, playlistFilterQuery, playlistSortMode]
  );
  const localQueue = useMemo(() => localViewRows.map((r) => r.track), [localViewRows]);

  const sharedViewRows = useMemo(
    () =>
      activeSharedPlaylist
        ? filterAndSortPlaylistTracks(activeSharedPlaylist.tracks, playlistFilterQuery, playlistSortMode)
        : [],
    [activeSharedPlaylist, playlistFilterQuery, playlistSortMode]
  );
  const sharedQueue = useMemo(() => sharedViewRows.map((r) => r.track), [sharedViewRows]);

  useEffect(() => {
    setAddFinderOverride(null);
    setAddSearchQuery('');
    setAddSearchResults([]);
    setPlaylistFilterQuery('');
    setPlaylistSortMode('custom');
    setIsEditingName(false);
    setSessionSkippedIds([]);
    setRecPool([]);
    setHeroMoreMenu(null);
    setDuplicatesModalOpen(false);
    setDupRemoveIndices([]);
  }, [activeLocalPlaylistId, activeSharedPlaylistId]);

  useEffect(() => {
    if (typeof window === 'undefined' || !duplicatesModalOpen) return;
    const onAndroidBack = (e: Event) => {
      e.preventDefault();
      setDuplicatesModalOpen(false);
    };
    window.addEventListener('pmusic:android-back', onAndroidBack);
    return () => window.removeEventListener('pmusic:android-back', onAndroidBack);
  }, [duplicatesModalOpen]);

  const openHeroMoreDropdown = (
    e: React.MouseEvent<HTMLButtonElement>,
    id: string,
    title: string,
    tracks: Track[],
    playlistId: string
  ) => {
    if (heroMoreMenu?.id === id) {
      setHeroMoreMenu(null);
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
    const estH = 186;
    const top = r.bottom + estH + 12 > winH ? Math.max(12, r.top - estH - 8) : r.bottom + 8;
    const right = Math.max(12, Math.min(winW - 260, winW - r.right));
    setHeroMoreMenu({ id, top, right, tracks, title, playlistId });
  };

  useEffect(() => {
    if (!activeLocalPlaylistId || !activeLocalPlaylist) {
      recTrackIdsRef.current = { plId: '', ids: new Set() };
      setRecPool([]);
      setIsLoadingRecs(false);
      return;
    }

    const currentIds = new Set(activeLocalPlaylist.tracks.map((t) => t.id));
    if (activeLocalPlaylist.tracks.length < 10) {
      recTrackIdsRef.current = { plId: activeLocalPlaylistId, ids: currentIds };
      setRecPool([]);
      setIsLoadingRecs(false);
      return;
    }

    const prevSnap = recTrackIdsRef.current;
    const isSamePlaylist = prevSnap.plId === activeLocalPlaylistId;
    const crossedThreshold = isSamePlaylist && prevSnap.ids.size < 10;
    recTrackIdsRef.current = { plId: activeLocalPlaylistId, ids: currentIds };

    if (!isSamePlaylist || crossedThreshold) {
      let cancelled = false;
      setIsLoadingRecs(true);
      const recTimer = setTimeout(() => {
        if (cancelled) return;
        void fetchPlaylistRecommendations(activeLocalPlaylistId).then((fresh) => {
          if (cancelled) return;
          setRecPool(fresh);
          setIsLoadingRecs(false);
        });
      }, 110);

      return () => {
        cancelled = true;
        clearTimeout(recTimer);
      };
    }

    // Same playlist & already above threshold: prune newly added tracks in-place without reloading the whole list.
    setRecPool((prev) => prev.filter((item) => !currentIds.has(item.id)));
    return undefined;
  }, [
    activeLocalPlaylistId,
    activeLocalTrackIdsKey,
    fetchPlaylistRecommendations,
  ]);

function isCompilationOrJunkAppearanceTrack(t: Track): boolean {
  const hay = `${t.album?.name ?? ''} ${t.title}`.toLowerCase();
  return /\b(?:various artists|varios artistas|hits\s*20\d{2}|éxitos\s*20\d{2}|exitos\s*20\d{2}|top\s*(?:50|100|hits)|summer\s*hits|best\s*of|lo\s*mejor\s*de|karaoke|tribute|sped\s*up|slowed(?:\s*\+\s*reverb)?|8d\s*audio|dj\s*mix|megamix)\b/i.test(
    hay
  );
}

function buildSortedAppearancePool(
  artistName: string,
  appearances: Track[],
  topSongs: Track[],
  resolvedDates: Record<string, string>
): Track[] {
  const artistKeyNorm = artistName.trim().toLowerCase();
  const isRealAppearanceTrack = (t: Track): boolean =>
    !isCompilationOrJunkAppearanceTrack(t) &&
    (t.artists.length > 1 || (t.artists[0]?.name ?? '').trim().toLowerCase() !== artistKeyNorm);
  return Array.from(
    new Map<string, Track>([...appearances, ...topSongs].map((t) => [t.id, t])).values()
  )
    .filter(isRealAppearanceTrack)
    .sort((a, b) => {
      const ra = a.releaseDate || resolvedDates[a.id] || '';
      const rb = b.releaseDate || resolvedDates[b.id] || '';
      const aExact = Boolean(ra && /^\d{4}-\d{2}-\d{2}/.test(ra));
      const bExact = Boolean(rb && /^\d{4}-\d{2}-\d{2}/.test(rb));
      if (aExact !== bExact) return aExact ? -1 : 1;
      const da = ra || `${a.releaseYear ?? 0}-01-01`;
      const db = rb || `${b.releaseYear ?? 0}-01-01`;
      const cmp = db.localeCompare(da);
      if (cmp !== 0) return cmp;
      const na = Number.parseInt(a.id.replace(/\D/g, ''), 10) || 0;
      const nb = Number.parseInt(b.id.replace(/\D/g, ''), 10) || 0;
      return nb - na;
    });
}

const activeArtistLatestAppearanceCandidate = (() => {
    if (activeDetailView?.kind !== 'artist') return null;
    const { artist, appearances = [], topSongs = [] } = activeDetailView.data;
    const pool = buildSortedAppearancePool(artist.name, appearances, topSongs, resolvedAppearanceDates);
    return pool.find((t) => !t.releaseDate && !resolvedAppearanceDates[t.id] && t.id.startsWith('dz_')) ?? pool[0] ?? null;
  })();

  useEffect(() => {
    const tr = activeArtistLatestAppearanceCandidate;
    if (!tr || tr.releaseDate || !tr.id.startsWith('dz_')) return;
    if (resolvedAppearanceDates[tr.id]) return;
    const dzId = tr.id.slice(3);
    if (!dzId) return;
    let cancelled = false;
    void fetch(`/api/dz-proxy?path=${encodeURIComponent(`/track/${dzId}`)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const relDate = String(data.release_date ?? data.album?.release_date ?? '').trim();
        if (relDate) {
          setResolvedAppearanceDates((prev) => ({ ...prev, [tr.id]: relDate }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeArtistLatestAppearanceCandidate?.id, activeArtistLatestAppearanceCandidate?.releaseDate, resolvedAppearanceDates]);

  if (!activeDetailView) return null;

  if (activeDetailView.kind === 'artist') {
    const isArtistLoading = Boolean(activeDetailView.isLoading);
    const {
      artist,
      bannerUrl,
      description,
      topSongs,
      appearances = [],
      albums,
      singles,
      relatedArtists,
    } = activeDetailView.data;
    const popularSongs = topSongs.slice(0, 10);
    const visiblePopularSongs = showAllPopular ? popularSongs : popularSongs.slice(0, 5);

    const isValidHeroUrl = (raw?: string | null): raw is string => {
      const u = (raw ?? '').trim();
      if (!u) return false;
      return !/images\/artist\/\/|\/artist\/d41d8cd98f00b204e9800998ecf8427e/i.test(u);
    };
    const heroCandidates = Array.from(
      new Set([bannerUrl, artist.thumbnailUrl].filter(isValidHeroUrl))
    );
    const activeHeroImage = heroCandidates[heroCandidateIdx] ?? null;
    const optimizedHeroUrl = activeHeroImage ? optimizeArtworkUrl(activeHeroImage, 'banner') : null;
    const lowResHeroPlaceholder = artist.thumbnailUrl
      ? getLowResPreviewUrl(artist.thumbnailUrl)
      : activeHeroImage
        ? getLowResPreviewUrl(activeHeroImage)
        : null;
    const hasHeroPhoto = Boolean(optimizedHeroUrl || lowResHeroPlaceholder);

    const dedupedSingles = (() => {
      const rawSingles = singles ?? [];
      if (!albums.length || !rawSingles.length) return rawSingles;
      const hashRe = /\/images\/cover\/([a-f0-9]{16,})\//i;
      const parseTs = (iso?: string): number | null => {
        if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
        const ms = Date.parse(iso.slice(0, 10));
        return Number.isFinite(ms) ? ms : null;
      };
      const albumByCover = new Map<string, Array<{ ts: number | null; year?: number }>>();
      for (const al of albums) {
        const m = (al.thumbnailUrl ?? '').match(hashRe);
        if (!m?.[1]) continue;
        const hash = m[1].toLowerCase();
        const list = albumByCover.get(hash) ?? [];
        list.push({ ts: parseTs(al.releaseDate), year: al.year });
        albumByCover.set(hash, list);
      }
      const WATERFALL_WINDOW_MS = 21 * 86_400_000;
      return rawSingles.filter((sg) => {
        const m = (sg.thumbnailUrl ?? '').match(hashRe);
        if (!m?.[1]) return true;
        const candidates = albumByCover.get(m[1].toLowerCase());
        if (!candidates?.length) return true;
        const sTs = parseTs(sg.releaseDate);
        for (const al of candidates) {
          if (sTs !== null && al.ts !== null) {
            if (Math.abs(sTs - al.ts) <= WATERFALL_WINDOW_MS) return false;
          } else if (!sg.year || !al.year || sg.year === al.year) {
            return false;
          }
        }
        return true;
      });
    })();
    const knownTrackPoolByAlbumId = new Map<string, Set<string>>();
    const knownTrackPoolByAlbumTitle = new Map<string, Set<string>>();
    for (const tr of [...topSongs, ...appearances]) {
      const tKey = `${tr.id || ''}:${tr.title.trim().toLowerCase()}`;
      if (tr.album?.id) {
        const set = knownTrackPoolByAlbumId.get(tr.album.id) ?? new Set<string>();
        set.add(tKey);
        knownTrackPoolByAlbumId.set(tr.album.id, set);
      }
      if (tr.album?.name) {
        const normName = tr.album.name.trim().toLowerCase();
        if (normName) {
          const set = knownTrackPoolByAlbumTitle.get(normName) ?? new Set<string>();
          set.add(tKey);
          knownTrackPoolByAlbumTitle.set(normName, set);
        }
      }
    }
    const getEffectiveTrackCount = (sg: AlbumSummary): number => {
      const storeCount = albumTrackCountById[sg.id] ?? 0;
      const idPoolCount = knownTrackPoolByAlbumId.get(sg.id)?.size ?? 0;
      const titlePoolCount =
        knownTrackPoolByAlbumTitle.get(sg.title.trim().toLowerCase())?.size ?? 0;
      return Math.max(sg.trackCount ?? 0, storeCount, idPoolCount, titlePoolCount);
    };
    const isEpRelease = (sg: AlbumSummary): boolean =>
      sg.recordType === 'ep' ||
      getEffectiveTrackCount(sg) > 1 ||
      /\bep\b/i.test(sg.title);
    const epsList = dedupedSingles
      .filter(isEpRelease)
      .map((sg) => {
        const count = getEffectiveTrackCount(sg);
        return {
          ...sg,
          ...(count > 0 ? { trackCount: count } : {}),
          recordType: 'ep' as const,
          releaseKind: 'EP' as const,
        };
      });
    const pureSinglesList = dedupedSingles
      .filter((sg) => !isEpRelease(sg))
      .map((sg) => ({ ...sg, releaseKind: 'Sencillo' as const }));
    const albumsMapped = albums.map((al) => ({ ...al, releaseKind: 'Álbum' as const }));

    const allReleases = [...albumsMapped, ...epsList, ...pureSinglesList].sort((a, b) => {
      const da = a.releaseDate ?? `${a.year ?? 0}-01-01`;
      const db = b.releaseDate ?? `${b.year ?? 0}-01-01`;
      return db.localeCompare(da);
    });
    const latestRelease = allReleases[0] ?? null;
    const isFromLatestRelease = (t: Track): boolean => {
      if (!latestRelease) return false;
      const tTitle = t.title.trim().toLowerCase();
      const tAlbum = (t.album?.name ?? '').trim().toLowerCase();
      const relTitle = latestRelease.title.trim().toLowerCase();
      return tTitle === relTitle || (Boolean(tAlbum) && tAlbum === relTitle);
    };
    const mergedAppearancePool = buildSortedAppearancePool(
      artist.name,
      appearances,
      topSongs,
      resolvedAppearanceDates
    );
    const latestAppearance: Track | null =
      mergedAppearancePool.find((t) => !isFromLatestRelease(t)) ??
      mergedAppearancePool[0] ??
      null;
    const isDistinctAppearance = Boolean(
      latestAppearance && (!latestRelease || !isFromLatestRelease(latestAppearance))
    );
    const filteredDiscography =
      artistDiscoTab === 'albums'
        ? albumsMapped
        : artistDiscoTab === 'eps'
          ? epsList
          : artistDiscoTab === 'singles'
            ? pureSinglesList
            : allReleases;
    const trimmedDesc = (description ?? '').trim();
    const hasBioText =
      Boolean(trimmedDesc) &&
      trimmedDesc.toLowerCase() !== (artist.subscribersText ?? '').trim().toLowerCase();

    const artistNameNorm = artist.name.trim().toLowerCase();
    const isPlayingThisArtist = Boolean(
      currentTrack &&
        currentTrack.artists.some(
          (a) => a.id === artist.id || a.name.trim().toLowerCase() === artistNameNorm
        )
    );

    const handleArtistPlay = () => {
      if (isPlayingThisArtist) {
        void togglePlayPause();
      } else if (alwaysShuffle) {
        void playArtistShuffled(artist, topSongs, albums, singles);
      } else if (topSongs[0]) {
        void playTrack(topSongs[0], topSongs);
      }
    };

    const handleArtistShuffle = () => {
      void playArtistShuffled(artist, topSongs, albums, singles);
    };

    const [hdrR, hdrG, hdrB] = artistHeaderRgb ?? [20, 20, 26];
    const stickyBgGradient = `linear-gradient(180deg, rgba(${hdrR}, ${hdrG}, ${hdrB}, 0.96) 0%, rgba(${Math.round(hdrR * 0.64)}, ${Math.round(hdrG * 0.64)}, ${Math.round(hdrB * 0.64)}, 0.96) 100%)`;
    const isLikedArtist =
      favoriteArtists.some(
        (fa) => fa.artistId === artist.id || fa.artistName.toLowerCase() === artist.name.toLowerCase()
      ) || isArtistFavorite(artist.name);

    const handleToggleArtistLike = () => {
      void toggleFavoriteArtist({
        id: artist.id,
        name: artist.name,
        thumbnailUrl: artist.thumbnailUrl ?? activeHeroImage ?? undefined,
      });
    };

    const renderStickyHeaderRow = (isStickyTestTarget: boolean) => (
      <>
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3.5">
          <button
            type="button"
            data-testid={isStickyTestTarget ? 'artist-sticky-play-btn' : undefined}
            aria-label={isPlayingThisArtist && isPlaying ? 'Pausar' : `Reproducir ${artist.name}`}
            onClick={handleArtistPlay}
            className="pm-pressable flex h-10 w-10 shrink-0 items-center justify-center bg-transparent text-white transition-transform duration-150 hover:scale-110 active:scale-90 focus:outline-none"
          >
            {isPlayingThisArtist && isPlaying ? (
              <RoundedPauseIcon className="h-7 w-7 drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]" />
            ) : (
              <RoundedPlayIcon className="h-7 w-7 translate-x-[1px] drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]" />
            )}
          </button>
          <span className="truncate text-lg font-black tracking-tight text-white sm:text-xl">
            {artist.name}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            aria-label={isLikedArtist ? `Quitar ${artist.name} de favoritos` : `Dar me gusta a ${artist.name}`}
            aria-pressed={isLikedArtist}
            onClick={handleToggleArtistLike}
            className={`pm-pressable flex h-10 w-10 shrink-0 items-center justify-center bg-transparent transition-transform duration-150 hover:scale-110 active:scale-90 focus:outline-none ${
              isLikedArtist ? 'text-rose-400' : 'text-white/85 hover:text-white'
            }`}
          >
            <LiquidHeartIcon liked={isLikedArtist} className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label={`Aleatorio ${artist.name}`}
            onClick={handleArtistShuffle}
            className="pm-pressable relative flex h-10 w-10 shrink-0 items-center justify-center bg-transparent text-white/85 transition-transform duration-150 hover:scale-110 hover:text-white active:scale-90 focus:outline-none"
          >
            <Shuffle className="h-5 w-5" />
            {isPlayingThisArtist && shuffleEnabled && (
              <span className="absolute bottom-1 h-1 w-1 rounded-full bg-white" />
            )}
          </button>
        </div>
      </>
    );

    return (
      <div className="pm-page-enter">
        {/* Desktop Sticky Scroll Bar colored from the artist's photo */}
        <div className="hidden sm:block sticky top-0 z-30 -mx-7 h-0 overflow-visible">
          <div
            data-testid="artist-sticky-header"
            data-visible={artistStickyVisible ? 'true' : 'false'}
            aria-hidden={!artistStickyVisible}
            style={{ background: stickyBgGradient }}
            className={`flex h-[64px] items-center justify-between gap-3 px-7 shadow-[0_10px_28px_rgba(0,0,0,0.45)] backdrop-blur-2xl transition-all duration-200 ${
              artistStickyVisible
                ? 'pointer-events-auto translate-y-0 opacity-100'
                : 'pointer-events-none -translate-y-2 opacity-0'
            }`}
          >
            {renderStickyHeaderRow(true)}
          </div>
        </div>

        {/* Mobile Sticky Scroll Bar integrated cleanly right below pinned mobile controls */}
        <div
          data-testid="artist-sticky-header-mobile"
          data-visible={artistStickyVisible ? 'true' : 'false'}
          aria-hidden={!artistStickyVisible}
          style={{ background: stickyBgGradient }}
          className={`sm:hidden fixed inset-x-0 top-0 z-[35] rounded-b-[20px] px-4 pt-[calc(max(0.8rem,var(--pm-safe-top,env(safe-area-inset-top)))+3.1rem)] pb-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.5)] backdrop-blur-2xl transition-all duration-200 ${
            artistStickyVisible
              ? 'pointer-events-auto translate-y-0 opacity-100'
              : 'pointer-events-none -translate-y-3 opacity-0'
          }`}
        >
          <div className="flex h-11 items-center justify-between gap-3">
            {renderStickyHeaderRow(false)}
          </div>
        </div>

        {/* Full-Bleed Atmospheric Banner (collapses to compact typographic header when no valid photo) */}
        <section
          ref={heroSectionRef}
          data-testid="artist-hero-banner"
          data-surface="content"
          className={
            hasHeroPhoto
              ? 'relative -mx-4 flex min-h-[340px] flex-col justify-end overflow-hidden bg-[var(--pm-bg-stage)] px-5 pt-[calc(5.2rem+var(--pm-safe-top,env(safe-area-inset-top)))] pb-6 sm:-mx-7 sm:min-h-[360px] sm:p-8 sm:pb-7'
              : 'relative -mx-4 flex min-h-0 flex-col justify-end overflow-hidden bg-[var(--pm-bg-stage)] px-5 pt-[calc(4.7rem+var(--pm-safe-top,env(safe-area-inset-top)))] pb-3 sm:-mx-7 sm:px-7 sm:pt-7 sm:pb-3'
          }
        >
          {(optimizedHeroUrl || lowResHeroPlaceholder) && (
            <>
              {lowResHeroPlaceholder && heroLoadedUrl !== optimizedHeroUrl && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full scale-110 bg-cover bg-[50%_22%] blur-xl opacity-80"
                  style={{ backgroundImage: `url("${lowResHeroPlaceholder}")` }}
                />
              )}
              {optimizedHeroUrl && (
                <img
                  src={optimizedHeroUrl}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  decoding="async"
                  fetchPriority="high"
                  onLoad={() => setHeroLoadedUrl(optimizedHeroUrl)}
                  onError={() => setHeroCandidateIdx((i) => i + 1)}
                  className={`pointer-events-none absolute inset-0 h-full w-full scale-[1.02] object-cover object-[50%_22%] transition-opacity duration-300 ${
                    heroLoadedUrl === optimizedHeroUrl || !lowResHeroPlaceholder ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background: heroBarIsLight
                    ? 'linear-gradient(180deg, transparent 0%, transparent 32%, color-mix(in srgb, var(--pm-bg-stage) 45%, transparent) 66%, color-mix(in srgb, var(--pm-bg-stage) 84%, transparent) 84%, var(--pm-bg-stage) 100%)'
                    : 'linear-gradient(180deg, transparent 0%, transparent 22%, color-mix(in srgb, var(--pm-bg-stage) 16%, transparent) 46%, color-mix(in srgb, var(--pm-bg-stage) 52%, transparent) 66%, color-mix(in srgb, var(--pm-bg-stage) 84%, transparent) 82%, color-mix(in srgb, var(--pm-bg-stage) 97%, transparent) 93%, var(--pm-bg-stage) 100%)',
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'linear-gradient(90deg, color-mix(in srgb, var(--pm-bg-stage) 62%, transparent) 0%, transparent 55%)',
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-2 bg-[var(--pm-bg-stage)]"
              />
            </>
          )}

          <div className="relative z-10 flex flex-col gap-3 md:flex-row md:items-end md:justify-between md:gap-4">
            <div className="min-w-0 flex-1 space-y-1.5">
              <h1 className="truncate text-4xl font-black tracking-tight pm-text-primary drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)] sm:text-5xl md:text-6xl">
                {artist.name}
              </h1>
              {(artist.subscribersText || description) && (
                <p className="text-xs font-semibold pm-text-secondary drop-shadow sm:text-sm">
                  {artist.subscribersText ?? description}
                </p>
              )}
            </div>

            <div
              data-testid="detail-hero-actions"
              className="flex w-full shrink-0 flex-row-reverse items-center justify-end gap-2 self-start pb-0.5 sm:gap-3.5 md:w-auto md:flex-row md:self-end"
            >
              <button
                type="button"
                data-testid="artist-like-btn"
                aria-label={isLikedArtist ? `Quitar ${artist.name} de favoritos` : `Dar me gusta a ${artist.name}`}
                aria-pressed={isLikedArtist}
                onClick={handleToggleArtistLike}
                className={`pm-pressable relative flex h-12 w-12 items-center justify-center bg-transparent drop-shadow-[0_4px_14px_rgba(0,0,0,0.55)] transition-transform duration-150 hover:scale-110 active:scale-90 focus:outline-none sm:h-14 sm:w-14 ${
                  isLikedArtist ? 'text-rose-400' : 'text-white/85 hover:text-white'
                }`}
              >
                <LiquidHeartIcon liked={isLikedArtist} className="h-6 w-6 sm:h-7 sm:w-7" />
              </button>

              <button
                type="button"
                data-testid="artist-shuffle-btn"
                aria-label="Aleatorio"
                aria-pressed={isPlayingThisArtist && shuffleEnabled}
                onClick={handleArtistShuffle}
                disabled={isArtistLoading && topSongs.length === 0}
                className="pm-pressable relative flex h-12 w-12 items-center justify-center bg-transparent text-white/85 drop-shadow-[0_4px_14px_rgba(0,0,0,0.55)] transition-transform duration-150 hover:scale-110 hover:text-white active:scale-90 focus:outline-none disabled:opacity-40 sm:h-14 sm:w-14"
              >
                <Shuffle className="h-6 w-6 sm:h-7 sm:w-7" />
                {isPlayingThisArtist && shuffleEnabled && (
                  <span className="absolute bottom-1 h-1.5 w-1.5 rounded-full bg-white shadow" />
                )}
              </button>

              <button
                type="button"
                data-testid="artist-play-btn"
                aria-label={isPlayingThisArtist && isPlaying ? 'Pausar' : 'Reproducir'}
                onClick={handleArtistPlay}
                disabled={isArtistLoading && topSongs.length === 0}
                className="pm-pressable flex h-16 w-16 items-center justify-center overflow-visible bg-transparent text-white drop-shadow-[0_6px_22px_rgba(0,0,0,0.6)] transition-transform duration-150 hover:scale-105 active:scale-90 focus:outline-none disabled:opacity-40 sm:h-[72px] sm:w-[72px]"
              >
                {isPlayingThisArtist && isPlaying ? (
                  <RoundedPauseIcon className="h-[56px] w-[56px] sm:h-[66px] sm:w-[66px]" />
                ) : (
                  <RoundedPlayIcon className="h-[56px] w-[56px] translate-x-[2px] sm:h-[66px] sm:w-[66px]" />
                )}
              </button>
            </div>
          </div>
        </section>

        <div className="mt-6 space-y-6">
          {/* Popular Songs + Latest Release Feature Grid */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className={`space-y-2 ${latestRelease || isArtistLoading ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
              <div className="flex items-center justify-between">
                <h2 className="text-[20px] font-bold pm-text-primary">Populares</h2>
                {popularSongs.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllPopular((v) => !v)}
                    className="pm-pressable inline-flex items-center gap-1 bg-transparent px-1 py-1 text-xs font-semibold pm-text-tertiary transition-colors hover:text-[var(--pm-text-primary)]"
                  >
                    <span>{showAllPopular ? 'Ver menos' : 'Ver más'}</span>
                    {showAllPopular ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </div>
              {isArtistLoading && visiblePopularSongs.length === 0 ? (
                <div
                  data-testid="artist-loading-skeleton"
                  className="space-y-2 py-1"
                  aria-label="Cargando canciones populares"
                >
                  {[0, 1, 2, 3, 4].map((row) => (
                    <div
                      key={row}
                      className="flex items-center gap-3 rounded-[10px] bg-white/[0.03] px-2.5 py-2"
                    >
                      <div className="pm-skeleton-shimmer h-10 w-10 shrink-0 rounded-[7px]" />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="pm-skeleton-shimmer h-3.5 w-44 rounded" />
                        <div className="pm-skeleton-shimmer h-2.5 w-28 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-0.5">
                  {visiblePopularSongs.map((track, idx) => (
                    <TrackListRow
                      key={track.id}
                      track={track}
                      index={idx}
                      queueContext={topSongs}
                    />
                  ))}
                </div>
              )}
            </section>

            {isArtistLoading && !latestRelease ? (
              <section className="space-y-4 lg:col-span-5">
                <div className="space-y-2">
                  <h2 className="text-[20px] font-bold pm-text-primary">Último lanzamiento</h2>
                  <div className="pm-surface-card pm-no-hover flex items-center gap-4 rounded-[18px] p-4">
                    <div className="pm-skeleton-shimmer h-24 w-24 shrink-0 rounded-[12px]" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="pm-skeleton-shimmer h-4 w-20 rounded-full" />
                      <div className="pm-skeleton-shimmer h-4 w-40 rounded" />
                      <div className="pm-skeleton-shimmer h-3 w-24 rounded" />
                    </div>
                  </div>
                </div>
              </section>
            ) : (
              (latestRelease || latestAppearance) && (
                <section className="space-y-4 lg:col-span-5">
                  {latestRelease && (
                    <div className="space-y-2">
                      <h2 className="text-[20px] font-bold pm-text-primary">Último lanzamiento</h2>
                      <button
                        type="button"
                        data-testid="artist-latest-release-card"
                        onClick={() =>
                          void openAlbumDetail(latestRelease.id, {
                            title: latestRelease.title,
                            artist: latestRelease.artists?.[0]?.name ?? artist.name,
                            thumbnailUrl: latestRelease.thumbnailUrl,
                          })
                        }
                        className="pm-surface-card pm-card-lift group flex w-full items-center gap-4 rounded-[18px] p-4 text-left"
                      >
                        <img
                          src={optimizeArtworkUrl(latestRelease.thumbnailUrl, 'card')}
                          alt={latestRelease.title}
                          loading="lazy"
                          decoding="async"
                          className="h-24 w-24 shrink-0 rounded-[12px] object-cover shadow-lg transition-transform duration-300 group-hover:scale-[1.04]"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          {(() => {
                            const relDateLabel = formatSpanishReleaseDate(
                              latestRelease.releaseDate,
                              latestRelease.year
                            );
                            return (
                              <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.08] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider pm-text-secondary">
                                {latestRelease.releaseKind}
                                {relDateLabel ? ` · ${relDateLabel}` : ''}
                              </span>
                            );
                          })()}
                          <div className="line-clamp-2 text-base font-bold leading-snug pm-text-primary group-hover:underline">
                            {latestRelease.title}
                          </div>
                          <div className="truncate text-xs pm-text-tertiary">
                            {artist.name}
                          </div>
                        </div>
                      </button>
                    </div>
                  )}

                  {(latestAppearance || latestRelease) && (
                    <div className="space-y-2">
                      <h2 className="text-[20px] font-bold pm-text-primary">Última aparición</h2>
                      {latestAppearance && (isDistinctAppearance || !latestRelease) ? (
                        <button
                          type="button"
                          data-testid="artist-latest-appearance-card"
                          onClick={() =>
                            void playTrack(latestAppearance, [latestAppearance, ...topSongs])
                          }
                          className="pm-surface-card pm-card-lift group flex w-full items-center gap-4 rounded-[18px] p-4 text-left"
                        >
                          <img
                            src={optimizeArtworkUrl(latestAppearance.thumbnailUrl, 'card')}
                            alt={latestAppearance.title}
                            loading="lazy"
                            decoding="async"
                            className="h-24 w-24 shrink-0 rounded-[12px] object-cover shadow-lg transition-transform duration-300 group-hover:scale-[1.04]"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            {(() => {
                              const appearanceDateLabel = formatSpanishReleaseDate(
                                latestAppearance.releaseDate ||
                                  resolvedAppearanceDates[latestAppearance.id],
                                latestAppearance.releaseYear
                              );
                              return (
                                <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.08] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider pm-text-secondary">
                                  <Clock className="h-3 w-3 shrink-0 opacity-80" />
                                  <span>{appearanceDateLabel || 'Sencillo'}</span>
                                </span>
                              );
                            })()}
                            <div className="line-clamp-2 text-base font-bold leading-snug pm-text-primary group-hover:underline">
                              {latestAppearance.title}
                            </div>
                            <div className="truncate text-xs pm-text-tertiary">
                              {latestAppearance.artists.map((a) => a.name).join(', ')}
                            </div>
                          </div>
                        </button>
                      ) : (
                        latestRelease && (
                          <button
                            type="button"
                            data-testid="artist-latest-appearance-card"
                            onClick={() =>
                              void openAlbumDetail(latestRelease.id, {
                                title: latestRelease.title,
                                artist: latestRelease.artists?.[0]?.name ?? artist.name,
                                thumbnailUrl: latestRelease.thumbnailUrl,
                              })
                            }
                            className="pm-surface-card pm-card-lift group flex w-full items-center gap-4 rounded-[18px] p-4 text-left"
                          >
                            <img
                              src={optimizeArtworkUrl(latestRelease.thumbnailUrl, 'card')}
                              alt={latestRelease.title}
                              loading="lazy"
                              decoding="async"
                              className="h-24 w-24 shrink-0 rounded-[12px] object-cover shadow-lg transition-transform duration-300 group-hover:scale-[1.04]"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              {(() => {
                                const relDateLabel = formatSpanishReleaseDate(
                                  latestRelease.releaseDate,
                                  latestRelease.year
                                );
                                return (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.08] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider pm-text-secondary">
                                    Último lanzamiento
                                    {relDateLabel ? ` · ${relDateLabel}` : ''}
                                  </span>
                                );
                              })()}
                              <div className="line-clamp-2 text-base font-bold leading-snug pm-text-primary group-hover:underline">
                                {latestRelease.title}
                              </div>
                              <div className="truncate text-xs pm-text-tertiary">
                                {artist.name}
                              </div>
                            </div>
                          </button>
                        )
                      )}
                    </div>
                  )}
                </section>
              )
            )}
          </div>

          {/* Discography Section with Interactive All / Albums / Singles Filter Pills, Desktop Scroll Arrows & Full Grid View */}
          {allReleases.length > 0 && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[20px] font-bold tracking-tight pm-text-primary md:text-[22px]">
                  Discografía
                </h2>
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="flex items-center gap-4" role="tablist" aria-label="Filtrar discografía">
                    {(
                      [
                        { id: 'all', label: 'Todo', count: allReleases.length },
                        { id: 'albums', label: 'Álbumes', count: albumsMapped.length },
                        { id: 'eps', label: 'EPs', count: epsList.length },
                        { id: 'singles', label: 'Sencillos', count: pureSinglesList.length },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={artistDiscoTab === tab.id}
                        onClick={() => setArtistDiscoTab(tab.id)}
                        className="pm-tab-liner pm-pressable shrink-0 text-xs"
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    data-testid="artist-disco-expand-btn"
                    onClick={() => setArtistDiscoExpanded((prev) => !prev)}
                    className={`pm-pressable bg-transparent px-1 py-1 text-xs font-semibold transition-colors ${
                      artistDiscoExpanded
                        ? 'pm-text-primary'
                        : 'pm-text-tertiary hover:text-[var(--pm-text-primary)]'
                    }`}
                  >
                    {artistDiscoExpanded ? 'Carrusel' : 'Ver todo'}
                  </button>
                  <div className="hidden items-center gap-1 md:flex">
                    <button
                      type="button"
                      data-testid="artist-disco-scroll-left"
                      aria-label="Desplazar discografía a la izquierda"
                      onClick={() => {
                        if (artistDiscoExpanded) {
                          setArtistDiscoExpanded(false);
                          requestAnimationFrame(() => {
                            const el = artistDiscoRailRef.current;
                            if (!el) return;
                            const step = Math.max(360, Math.round(el.clientWidth * 0.75));
                            el.scrollBy({ left: -step, behavior: 'smooth' });
                          });
                          return;
                        }
                        const el = artistDiscoRailRef.current;
                        if (!el) return;
                        const step = Math.max(360, Math.round(el.clientWidth * 0.75));
                        el.scrollBy({ left: -step, behavior: 'smooth' });
                      }}
                      className="pm-icon-btn inline-flex h-8 w-8 items-center justify-center"
                    >
                      <ChevronLeft className="h-[18px] w-[18px]" strokeWidth={1.9} />
                    </button>
                    <button
                      type="button"
                      data-testid="artist-disco-scroll-right"
                      aria-label="Desplazar discografía a la derecha"
                      onClick={() => {
                        if (artistDiscoExpanded) {
                          setArtistDiscoExpanded(false);
                          requestAnimationFrame(() => {
                            const el = artistDiscoRailRef.current;
                            if (!el) return;
                            const step = Math.max(360, Math.round(el.clientWidth * 0.75));
                            el.scrollBy({ left: step, behavior: 'smooth' });
                          });
                          return;
                        }
                        const el = artistDiscoRailRef.current;
                        if (!el) return;
                        const step = Math.max(360, Math.round(el.clientWidth * 0.75));
                        el.scrollBy({ left: step, behavior: 'smooth' });
                      }}
                      className="pm-icon-btn inline-flex h-8 w-8 items-center justify-center"
                    >
                      <ChevronRight className="h-[18px] w-[18px]" strokeWidth={1.9} />
                    </button>
                  </div>
                </div>
              </div>

              {filteredDiscography.length === 0 ? (
                <div
                  data-testid="artist-disco-empty"
                  className="rounded-xl border border-[var(--pm-border-subtle)] bg-[var(--pm-bg-elevated)]/45 px-4 py-6 text-center text-xs pm-text-tertiary"
                >
                  No hay {artistDiscoTab === 'albums' ? 'álbumes' : artistDiscoTab === 'eps' ? 'EPs' : 'sencillos'} publicados en esta categoría.
                </div>
              ) : artistDiscoExpanded ? (
                <div
                  data-testid="artist-disco-full-grid"
                  className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 sm:gap-4"
                >
                  {filteredDiscography.map((al) => (
                    <CoverCard
                      key={`${al.releaseKind}-${al.id}`}
                      image={al.thumbnailUrl}
                      title={al.title}
                      subtitle={
                        al.year ? `${al.year} · ${al.releaseKind}` : al.releaseKind
                      }
                      badge={al.releaseKind}
                      selectableCollection={{
                        key: `album:${al.id}`,
                        kind: 'album',
                        id: al.id,
                        title: al.title,
                        artist: al.artists?.[0]?.name ?? artist.name,
                        thumbnailUrl: al.thumbnailUrl,
                      }}
                      fullWidth
                      onPrefetch={() =>
                        prefetchAlbumDetail(al.id, {
                          title: al.title,
                          artist: al.artists?.[0]?.name ?? artist.name,
                          thumbnailUrl: al.thumbnailUrl,
                        })
                      }
                      onOpen={() =>
                        void openAlbumDetail(al.id, {
                          title: al.title,
                          artist: al.artists?.[0]?.name ?? artist.name,
                          thumbnailUrl: al.thumbnailUrl,
                        })
                      }
                    />
                  ))}
                </div>
              ) : (
                <div
                  ref={artistDiscoRailRef}
                  onWheel={(e) => {
                    if (!e.shiftKey) return;
                    const el = artistDiscoRailRef.current;
                    if (!el || Math.abs(e.deltaY) === 0) return;
                    e.preventDefault();
                    el.scrollLeft += e.deltaY;
                  }}
                  className="pm-no-scrollbar -mx-4 flex snap-x scroll-pl-4 gap-3.5 overflow-x-auto px-4 py-1.5 sm:mx-0 sm:scroll-pl-1 sm:gap-4 sm:px-1 sm:py-2"
                >
                  {filteredDiscography.map((al) => (
                    <CoverCard
                      key={`${al.releaseKind}-${al.id}`}
                      image={al.thumbnailUrl}
                      title={al.title}
                      subtitle={
                        al.year ? `${al.year} · ${al.releaseKind}` : al.releaseKind
                      }
                      badge={al.releaseKind}
                      selectableCollection={{
                        key: `album:${al.id}`,
                        kind: 'album',
                        id: al.id,
                        title: al.title,
                        artist: al.artists?.[0]?.name ?? artist.name,
                        thumbnailUrl: al.thumbnailUrl,
                      }}
                      onPrefetch={() =>
                        prefetchAlbumDetail(al.id, {
                          title: al.title,
                          artist: al.artists?.[0]?.name ?? artist.name,
                          thumbnailUrl: al.thumbnailUrl,
                        })
                      }
                      onOpen={() =>
                        void openAlbumDetail(al.id, {
                          title: al.title,
                          artist: al.artists?.[0]?.name ?? artist.name,
                          thumbnailUrl: al.thumbnailUrl,
                        })
                      }
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {relatedArtists && relatedArtists.length > 0 && (
            <CarouselSection title="Artistas similares">
              {relatedArtists.map((rel) => (
                <CoverCard
                  key={rel.id}
                  image={rel.thumbnailUrl}
                  title={rel.name}
                  subtitle={rel.subscribersText ?? 'Artista'}
                  round
                  onPrefetch={() =>
                    prefetchArtistDetail(rel.id, {
                      name: rel.name,
                      thumbnailUrl: rel.thumbnailUrl,
                    })
                  }
                  onOpen={() =>
                    void openArtistDetail(rel.id, {
                      name: rel.name,
                      thumbnailUrl: rel.thumbnailUrl,
                    })
                  }
                />
              ))}
            </CarouselSection>
          )}

          {hasBioText && (
            <section className="space-y-2.5 pb-4">
              <h2 className="text-[20px] font-bold pm-text-primary">Información</h2>
              <div className="pm-surface-card pm-no-hover relative overflow-hidden rounded-[20px] p-5 sm:p-6">
                <p className="relative z-10 max-w-3xl text-sm leading-relaxed pm-text-secondary">
                  {description}
                </p>
              </div>
            </section>
          )}
        </div>
      </div>
    );
  }

  if (activeDetailView.kind === 'album') {
    const isAlbumLoading = Boolean(activeDetailView.isLoading);
    const { album, tracks } = activeDetailView.data;
    const isPlayingAlbum = Boolean(
      isPlaying && currentTrack && tracks.some((t) => t.id === currentTrack.id)
    );
    const albumDurText = formatPlaylistDuration(
      tracks.reduce((acc, t) => acc + (t.durationSec || 0), 0)
    );
    const releaseTypeLabel =
      !isAlbumLoading && tracks.length > 0 && tracks.length <= 2
        ? 'SINGLE'
        : !isAlbumLoading && tracks.length >= 3 && tracks.length <= 6
          ? 'EP'
          : 'ÁLBUM';
    const albumHeroCover =
      album.thumbnailUrl || tracks[0]?.thumbnailHighUrl || tracks[0]?.thumbnailUrl || '';
    const isDownloadingAlbum = playlistDownloadProgress?.playlistId === album.id;
    const allAlbumDownloaded =
      tracks.length > 0 && tracks.every((t) => offlineDownloads[t.id] === 'downloaded');

    return (
      <div className="pm-page-enter space-y-6">
        <section
          data-surface="content"
          data-testid="album-hero-banner"
          className="relative -mx-2.5 flex min-h-[260px] flex-col justify-end overflow-hidden bg-[var(--pm-bg-stage)] px-4 pt-[calc(5rem+var(--pm-safe-top,env(safe-area-inset-top)))] pb-5 sm:-mx-4 sm:min-h-[330px] sm:px-5 sm:pt-10 sm:pb-7 md:-mx-5 xl:-mx-7 xl:px-7"
        >
          {albumHeroCover && renderCharacteristicHeroBackdrop(heroTintRgb)}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, transparent 0%, color-mix(in srgb, var(--pm-bg-stage) 46%, transparent) 58%, var(--pm-bg-stage) 100%)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, color-mix(in srgb, var(--pm-bg-stage) 55%, transparent) 0%, transparent 60%)',
            }}
          />

          <div className="relative z-10 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="flex min-w-0 flex-1 flex-row items-center gap-3.5 sm:items-end sm:gap-6">
              {albumHeroCover ? (
                <div className="h-[104px] w-[104px] shrink-0 overflow-hidden rounded-[14px] shadow-[0_22px_50px_rgba(0,0,0,0.62)] ring-1 ring-white/15 sm:h-40 sm:w-40 sm:rounded-[16px]">
                  <TrackArtwork
                    trackId={tracks[0]?.id}
                    src={albumHeroCover}
                    title={album.title}
                    artistName={album.artists[0]?.name}
                    artistId={album.artists[0]?.id}
                    alt={album.title}
                    variant="card"
                    imgClassName="h-full w-full object-cover"
                  />
                </div>
              ) : (
                <div className="h-[104px] w-[104px] shrink-0 animate-pulse rounded-[14px] bg-white/[0.08] sm:h-40 sm:w-40 sm:rounded-[16px]" />
              )}

              <div className="min-w-0 flex-1 space-y-1 sm:space-y-1.5">
                <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/65">
                  {releaseTypeLabel}
                  {album.year ? ` · ${album.year}` : ''}
                </div>
                <h1 className="line-clamp-2 text-[27px] font-black leading-[1.06] tracking-tight text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)] sm:text-4xl md:text-5xl">
                  {album.title}
                </h1>
                <div className="text-xs font-semibold text-white/85 sm:text-sm">
                  <ArtistLinks
                    artists={album.artists}
                    singleLine={false}
                    linkClassName="hover:underline hover:text-white"
                  />
                </div>
                <div className="tabular-nums flex flex-wrap items-center gap-x-2.5 gap-y-0.5 pt-0.5 text-[12px] font-medium text-white/70 sm:text-[13px]">
                  <span className="inline-flex items-center gap-1.5">
                    <Music2 className="h-3.5 w-3.5 opacity-70" />
                    <span>
                      {isAlbumLoading && tracks.length === 0
                        ? 'Cargando…'
                        : `${tracks.length} ${tracks.length === 1 ? 'pista' : 'pistas'}`}
                    </span>
                  </span>
                  {albumDurText && (
                    <>
                      <span aria-hidden="true" className="opacity-35">•</span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 opacity-70" />
                        <span>{albumDurText}</span>
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div
              data-testid="detail-hero-actions"
              className="relative flex w-full shrink-0 flex-row-reverse flex-wrap items-center justify-end gap-2 self-start sm:gap-3 md:w-auto md:flex-row md:self-end md:pb-0.5"
            >
              <HeroIconAction
                label="Aleatorio"
                tooltip="Reproducir en aleatorio"
                pressed={isPlayingAlbum && shuffleEnabled}
                activeDot={isPlayingAlbum && shuffleEnabled}
                activeDotClass="bg-white"
                disabled={isAlbumLoading && tracks.length === 0}
                onClick={() => {
                  if (tracks[0]) {
                    void playCollection(tracks, { forceShuffle: true });
                  }
                }}
                className="text-white/85 drop-shadow-[0_3px_12px_rgba(0,0,0,0.6)] hover:text-white"
              >
                <Shuffle className="h-6 w-6 sm:h-7 sm:w-7" />
              </HeroIconAction>

              <HeroIconAction
                label={
                  isDownloadingAlbum
                    ? `Descargando ${playlistDownloadProgress.completed} de ${playlistDownloadProgress.total}`
                    : allAlbumDownloaded
                      ? 'Descargado offline'
                      : 'Descargar álbum offline'
                }
                tooltip={
                  isDownloadingAlbum
                    ? `Descargando ${playlistDownloadProgress.completed}/${playlistDownloadProgress.total}`
                    : allAlbumDownloaded
                      ? 'Descargado offline'
                      : 'Descargar álbum para escuchar sin conexión'
                }
                disabled={tracks.length === 0}
                badge={
                  isDownloadingAlbum
                    ? `${playlistDownloadProgress.completed}/${playlistDownloadProgress.total}`
                    : null
                }
                onClick={() => {
                  if (isDownloadingAlbum) cancelPlaylistDownload();
                  else void downloadPlaylistOffline(album.id, tracks, album.title);
                }}
                className="text-white/85 drop-shadow-[0_3px_12px_rgba(0,0,0,0.6)] hover:text-white"
              >
                <AnimatedDownloadIcon
                  status={isDownloadingAlbum ? 'downloading' : allAlbumDownloaded ? 'downloaded' : 'idle'}
                  size="lg"
                />
              </HeroIconAction>

              <div className="relative">
                <HeroIconAction
                  dataTestId="album-more-options-btn"
                  label="Más opciones de álbum"
                  tooltip="Más opciones"
                  disabled={isAlbumLoading && tracks.length === 0}
                  onClick={(e) =>
                    openHeroMoreDropdown(
                      e,
                      `album:${album.id}`,
                      album.title,
                      tracks,
                      album.id
                    )
                  }
                  className="text-white/85 drop-shadow-[0_3px_12px_rgba(0,0,0,0.6)] hover:text-white"
                >
                  <MoreHorizontal className="h-6 w-6 sm:h-7 sm:w-7" />
                </HeroIconAction>
              </div>

              <button
                type="button"
                aria-label={isPlayingAlbum ? 'Pausar álbum' : 'Reproducir álbum'}
                title={isPlayingAlbum ? 'Pausar' : 'Reproducir'}
                disabled={isAlbumLoading && tracks.length === 0}
                onClick={() => {
                  if (isPlayingAlbum) {
                    void togglePlayPause();
                  } else if (tracks[0]) {
                    void playCollection(tracks);
                  }
                }}
                className="pm-pressable mr-1 flex h-[72px] w-[72px] items-center justify-center overflow-visible border-0 bg-transparent text-white drop-shadow-[0_6px_22px_rgba(0,0,0,0.65)] transition-transform duration-150 hover:scale-105 active:scale-90 focus:outline-none disabled:opacity-40 sm:h-[86px] sm:w-[86px] md:ml-1 md:mr-0"
              >
                {isPlayingAlbum ? (
                  <RoundedPauseIcon className="h-[64px] w-[64px] sm:h-[78px] sm:w-[78px]" />
                ) : (
                  <RoundedPlayIcon className="h-[64px] w-[64px] translate-x-[2px] sm:h-[78px] sm:w-[78px]" />
                )}
              </button>
            </div>
          </div>
        </section>

        {isAlbumLoading && tracks.length === 0 ? (
          <div data-testid="album-loading-skeleton" className="space-y-2">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="flex items-center gap-3 rounded-[10px] bg-white/[0.03] px-3 py-2.5"
              >
                <div className="pm-skeleton-shimmer h-9 w-9 shrink-0 rounded-[7px]" />
                <div className="flex-1 space-y-1.5">
                  <div className="pm-skeleton-shimmer h-3.5 w-48 rounded" />
                  <div className="pm-skeleton-shimmer h-2.5 w-28 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div data-testid="detail-tracklist-card" className="pm-tracklist-card">
            <VirtualizedTrackList
              listKey={`album-${album.id}`}
              items={tracks}
              getKey={(t, idx) => `${t.id}-${idx}`}
              className="space-y-0.5"
              renderRow={(t, idx) => (
                <TrackListRow
                  track={t}
                  index={idx}
                  queueContext={tracks}
                />
              )}
            />
          </div>
        )}
        <HeroMorePortalMenu
          menu={heroMoreMenu}
          playlists={playlists}
          onClose={() => setHeroMoreMenu(null)}
          onShufflePlay={(tr) => void playCollection(tr, { isPlaylist: true, forceShuffle: true })}
          onPlayNext={(tr) => {
            insertTracksIntoQueueAt(tr, queueIndex + 1);
            showToast(`${tr.length} canciones añadidas a continuación`);
          }}
          onAddToQueue={(tr) => {
            tr.forEach((t) => addToQueue(t));
            showToast(`${tr.length} canciones añadidas a la cola`);
          }}
          onAddToExistingPlaylist={(plId, plName, tr) => {
            void addTracksToPlaylistBatch(plId, tr).then((added) =>
              showToast(`${added > 0 ? added : tr.length} canciones añadidas a «${plName}»`)
            );
          }}
          onSaveAsPlaylist={(title, tr) => {
            void createPlaylist(title, 'Guardada desde pMusic', tr).then((pl) =>
              showToast(`Playlist «${pl.name}» guardada`)
            );
          }}
          onLikeAll={(tr) => {
            void Promise.all(tr.map((t) => likeTrackIfNeeded(t))).then(() =>
              showToast(`${tr.length} canciones guardadas en Me gusta`)
            );
          }}
          onDownloadAll={(pid, tr, title) => void downloadPlaylistOffline(pid, tr, title)}
        />
      </div>
    );
  }

  if (activeDetailView.kind === 'playlist') {
    const { playlist, tracks } = activeDetailView.data;
    const totalDurText = formatPlaylistDuration(
      tracks.reduce((acc, t) => acc + (t.durationSec || 0), 0)
    );
    const edCover =
      playlist.thumbnailUrl || generatePlaylistCoverDataUrl(playlist.title, 0);
    const isDownloadingThis = playlistDownloadProgress?.playlistId === playlist.id;
    const allDownloaded =
      tracks.length > 0 && tracks.every((t) => offlineDownloads[t.id] === 'downloaded');
    const isDailyMix = playlist.source === 'mix' || playlist.id.startsWith('mix_');
    const isPlayingMixOrEd = Boolean(
      isPlaying && currentTrack && tracks.some((t) => t.id === currentTrack.id)
    );
    return (
      <div className={isDailyMix ? 'space-y-6' : 'pm-page-enter space-y-6'}>
        {isDailyMix ? (
          <DailyMixHeroBanner
            playlist={playlist}
            tracks={tracks}
            heroTintRgb={heroTintRgb}
            totalDurText={totalDurText}
            isPlayingThis={isPlayingMixOrEd}
            isDownloadingThis={isDownloadingThis}
            downloadProgress={playlistDownloadProgress}
            allDownloaded={allDownloaded}
            onPlayToggle={() => {
              if (isPlayingMixOrEd) {
                void togglePlayPause();
              } else if (tracks.length > 0) {
                void playCollection(tracks, { isPlaylist: true });
              }
            }}
            onDownloadToggle={() => {
              if (isDownloadingThis) cancelPlaylistDownload();
              else void downloadPlaylistOffline(playlist.id, tracks, playlist.title);
            }}
            onMoreClick={(e) =>
              openHeroMoreDropdown(
                e,
                `ed:${playlist.id}`,
                playlist.title,
                tracks,
                playlist.id
              )
            }
          />
        ) : (
        <section
          data-surface="content"
          data-testid="playlist-hero-banner"
          className="relative -mx-2.5 flex min-h-[290px] flex-col justify-end overflow-hidden bg-[var(--pm-bg-stage)] px-4 pt-[calc(5rem+var(--pm-safe-top,env(safe-area-inset-top)))] pb-6 sm:-mx-4 sm:min-h-[330px] sm:px-5 sm:pt-10 sm:pb-7 md:-mx-5 xl:-mx-7 xl:px-7"
        >
          {renderCharacteristicHeroBackdrop(heroTintRgb)}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, transparent 0%, color-mix(in srgb, var(--pm-bg-stage) 48%, transparent) 58%, var(--pm-bg-stage) 100%)',
            }}
          />
          <div className="relative z-10 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="flex min-w-0 flex-1 flex-row items-center gap-3.5 sm:items-end sm:gap-6">
              <img
                src={edCover}
                alt={playlist.title}
                className="h-[104px] w-[104px] shrink-0 rounded-[14px] object-cover shadow-[0_22px_50px_rgba(0,0,0,0.6)] ring-1 ring-white/15 sm:h-40 sm:w-40 sm:rounded-[16px]"
              />
              <div className="min-w-0 flex-1 space-y-1 sm:space-y-1.5">
                <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/65">
                  PLAYLIST pMUSIC
                </div>
                <h1 className="line-clamp-2 text-[27px] font-black leading-[1.06] tracking-tight text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.6)] sm:text-4xl md:text-5xl">
                  {playlist.title}
                </h1>
                {playlist.author && (
                  <p className="text-xs font-medium text-white/75 sm:text-sm">
                    {playlist.author}
                  </p>
                )}
                <div className="tabular-nums flex flex-wrap items-center gap-x-2.5 gap-y-0.5 pt-0.5 text-[12px] font-medium text-white/70 sm:text-[13px]">
                  <span className="inline-flex items-center gap-1.5">
                    <Music2 className="h-3.5 w-3.5 opacity-70" />
                    <span>{tracks.length} {tracks.length === 1 ? 'pista' : 'pistas'}</span>
                  </span>
                  {totalDurText && (
                    <>
                      <span aria-hidden="true" className="opacity-35">•</span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 opacity-70" />
                        <span>{totalDurText}</span>
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div
              data-testid="detail-hero-actions"
              className="relative flex w-full shrink-0 flex-row-reverse flex-wrap items-center justify-end gap-2 self-start sm:gap-3 md:w-auto md:flex-row md:self-end md:pb-0.5"
            >
              <HeroIconAction
                label={
                  isDownloadingThis
                    ? `Descargando ${playlistDownloadProgress.completed} de ${playlistDownloadProgress.total}`
                    : allDownloaded
                      ? 'Descargada offline'
                      : 'Descargar offline'
                }
                tooltip={
                  isDownloadingThis
                    ? `Descargando ${playlistDownloadProgress.completed}/${playlistDownloadProgress.total}`
                    : allDownloaded
                      ? 'Descargada offline'
                      : 'Descargar para escuchar sin conexión'
                }
                disabled={tracks.length === 0}
                badge={
                  isDownloadingThis
                    ? `${playlistDownloadProgress.completed}/${playlistDownloadProgress.total}`
                    : null
                }
                onClick={() => {
                  if (isDownloadingThis) cancelPlaylistDownload();
                  else void downloadPlaylistOffline(playlist.id, tracks, playlist.title);
                }}
                className="text-white/85 drop-shadow-[0_3px_12px_rgba(0,0,0,0.6)] hover:text-white"
              >
                <AnimatedDownloadIcon
                  status={isDownloadingThis ? 'downloading' : allDownloaded ? 'downloaded' : 'idle'}
                  size="lg"
                />
              </HeroIconAction>

              <div className="relative">
                <HeroIconAction
                  dataTestId="editorial-more-options-btn"
                  label="Más opciones de playlist"
                  tooltip="Más opciones"
                  onClick={(e) =>
                    openHeroMoreDropdown(
                      e,
                      `ed:${playlist.id}`,
                      playlist.title,
                      tracks,
                      playlist.id
                    )
                  }
                  className="text-white/85 drop-shadow-[0_3px_12px_rgba(0,0,0,0.6)] hover:text-white"
                >
                  <MoreHorizontal className="h-6 w-6 sm:h-7 sm:w-7" />
                </HeroIconAction>
              </div>

              <button
                type="button"
                aria-label={
                  isPlaying && currentTrack && tracks.some((t) => t.id === currentTrack.id)
                    ? 'Pausar'
                    : 'Reproducir'
                }
                title={
                  isPlaying && currentTrack && tracks.some((t) => t.id === currentTrack.id)
                    ? 'Pausar'
                    : shuffleEnabled || alwaysShuffle
                      ? 'Reproducir en aleatorio'
                      : 'Reproducir'
                }
                onClick={() => {
                  if (isPlaying && currentTrack && tracks.some((t) => t.id === currentTrack.id)) {
                    void togglePlayPause();
                  } else if (tracks.length > 0) {
                    void playCollection(tracks, { isPlaylist: true });
                  }
                }}
                className="pm-pressable mr-1 flex h-[72px] w-[72px] items-center justify-center overflow-visible border-0 bg-transparent text-white drop-shadow-[0_6px_22px_rgba(0,0,0,0.65)] transition-transform duration-150 hover:scale-105 active:scale-90 focus:outline-none disabled:opacity-40 sm:h-[86px] sm:w-[86px] md:ml-1 md:mr-0"
              >
                {isPlaying && currentTrack && tracks.some((t) => t.id === currentTrack.id) ? (
                  <RoundedPauseIcon className="h-[64px] w-[64px] sm:h-[78px] sm:w-[78px]" />
                ) : (
                  <RoundedPlayIcon className="h-[64px] w-[64px] translate-x-[2px] sm:h-[78px] sm:w-[78px]" />
                )}
              </button>
            </div>
          </div>
        </section>
        )}

        {activeDetailView.isLoading && tracks.length === 0 ? (
          <div data-testid="playlist-loading-skeleton" className="space-y-2">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <div
                key={i}
                className="flex h-16 items-center gap-3 rounded-[10px] bg-white/[0.03] px-3"
              >
                <div className="pm-skeleton-shimmer h-10 w-10 shrink-0 rounded-[8px]" />
                <div className="flex-1 space-y-1.5">
                  <div className="pm-skeleton-shimmer h-3.5 w-48 max-w-[65%] rounded" />
                  <div className="pm-skeleton-shimmer h-2.5 w-28 max-w-[40%] rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div data-testid="detail-tracklist-card" className="pm-tracklist-card">
            <VirtualizedTrackList
              listKey={`editorial-${playlist.id}`}
              items={tracks}
              initialChunk={isDailyMix ? 18 : 26}
              getKey={(t, idx) => `${t.id}-${idx}`}
              className="space-y-0.5"
              renderRow={(t, idx) => (
                <TrackListRow
                  track={t}
                  index={idx}
                  queueContext={tracks}
                />
              )}
            />
          </div>
        )}
        <HeroMorePortalMenu
          menu={heroMoreMenu}
          playlists={playlists}
          onClose={() => setHeroMoreMenu(null)}
          onShufflePlay={(tr) => void playCollection(tr, { isPlaylist: true, forceShuffle: true })}
          onPlayNext={(tr) => {
            insertTracksIntoQueueAt(tr, queueIndex + 1);
            showToast(`${tr.length} canciones añadidas a continuación`);
          }}
          onAddToQueue={(tr) => {
            tr.forEach((t) => addToQueue(t));
            showToast(`${tr.length} canciones añadidas a la cola`);
          }}
          onAddToExistingPlaylist={(plId, plName, tr) => {
            void addTracksToPlaylistBatch(plId, tr).then((added) =>
              showToast(`${added > 0 ? added : tr.length} canciones añadidas a «${plName}»`)
            );
          }}
          onSaveAsPlaylist={(title, tr) => {
            void createPlaylist(title, 'Guardada desde pMusic', tr).then((pl) =>
              showToast(`Playlist «${pl.name}» guardada`)
            );
          }}
          onLikeAll={(tr) => {
            void Promise.all(tr.map((t) => likeTrackIfNeeded(t))).then(() =>
              showToast(`${tr.length} canciones guardadas en Me gusta`)
            );
          }}
          onDownloadAll={(pid, tr, title) => void downloadPlaylistOffline(pid, tr, title)}
        />
      </div>
    );
  }

  if (activeDetailView.kind === 'friend_profile') {
    return <FriendProfileView userId={activeDetailView.userId} />;
  }

  if (activeDetailView.kind === 'friend_playlist') {
    const { playlist: fp, ownerUsername, ownerDisplayName } = activeDetailView;
    const fpTracks = fp.tracks ?? [];
    const fpCoverInfo = resolvePlaylistCoverInfo({
      id: fp.id,
      name: fp.name,
      coverUrl: fp.coverUrl,
      tracks: fpTracks,
    });
    const fpBackdropUrl =
      fpCoverInfo.url || fpCoverInfo.collageUrls?.[0] || fpTracks[0]?.thumbnailUrl || '';
    const fpDurationText = formatPlaylistDuration(
      fpTracks.reduce((acc, t) => acc + (t.durationSec || 0), 0)
    );
    const isPlayingThisFp =
      isPlaying && Boolean(currentTrack) && fpTracks.some((t) => t.id === currentTrack?.id);
    const cleanFpQuery = playlistFilterQuery.trim().toLowerCase();
    const visibleFpTracks = cleanFpQuery
      ? fpTracks.filter(
          (t) =>
            t.title.toLowerCase().includes(cleanFpQuery) ||
            t.artists.some((a) => a.name.toLowerCase().includes(cleanFpQuery)) ||
            (t.album?.name ?? '').toLowerCase().includes(cleanFpQuery)
        )
      : fpTracks;
    const kindTag =
      fp.kind === 'blend'
        ? 'BLEND PÚBLICA'
        : fp.kind === 'collab'
          ? 'COLABORATIVA PÚBLICA'
          : 'PLAYLIST PÚBLICA';

    return (
      <div data-testid="friend-playlist-detail" className="pm-page-enter space-y-6 pb-8">
        <section
          data-surface="content"
          data-testid="friend-playlist-hero-banner"
          className="relative -mx-2.5 flex min-h-[270px] flex-col justify-end overflow-hidden bg-[var(--pm-bg-stage)] px-4 pt-[calc(5rem+var(--pm-safe-top,env(safe-area-inset-top)))] pb-5 sm:-mx-4 sm:min-h-[340px] sm:px-5 sm:pt-10 sm:pb-7 md:-mx-5 xl:-mx-7 xl:px-7"
        >
          {fpBackdropUrl && renderCharacteristicHeroBackdrop(heroTintRgb)}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, transparent 0%, color-mix(in srgb, var(--pm-bg-stage) 44%, transparent) 56%, color-mix(in srgb, var(--pm-bg-stage) 88%, transparent) 84%, var(--pm-bg-stage) 100%)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, color-mix(in srgb, var(--pm-bg-stage) 55%, transparent) 0%, transparent 60%)',
            }}
          />

          <div className="relative z-10 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="flex min-w-0 flex-1 flex-row items-center gap-3.5 sm:items-end sm:gap-6">
              <PlaylistCoverArt
                coverInfo={fpCoverInfo}
                title={fp.name}
                className="h-[104px] w-[104px] shrink-0 rounded-[14px] shadow-[0_22px_50px_rgba(0,0,0,0.62)] ring-1 ring-white/15 sm:h-40 sm:w-40 sm:rounded-[16px]"
              />
              <div className="min-w-0 flex-1 space-y-1 sm:space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/70">
                  <ListMusic className="h-3 w-3" />
                  <span>{kindTag} · @{ownerUsername}</span>
                </div>
                <h1 className="line-clamp-2 text-[26px] font-black leading-[1.06] tracking-tight text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.6)] sm:text-4xl md:text-5xl">
                  {fp.name}
                </h1>
                {fp.description && (
                  <p className="line-clamp-2 text-xs font-medium text-white/75 sm:text-sm">
                    {fp.description}
                  </p>
                )}
                <div className="tabular-nums flex flex-wrap items-center gap-x-2.5 gap-y-0.5 pt-0.5 text-[12px] font-medium text-white/70 sm:text-[13px]">
                  <span>De {ownerDisplayName}</span>
                  <span aria-hidden="true" className="opacity-35">•</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Music2 className="h-3.5 w-3.5 opacity-70" />
                    <span>
                      {fp.trackCount || fpTracks.length}{' '}
                      {(fp.trackCount || fpTracks.length) === 1 ? 'pista' : 'pistas'}
                    </span>
                  </span>
                  {fpDurationText && (
                    <>
                      <span aria-hidden="true" className="opacity-35">•</span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 opacity-70" />
                        <span>{fpDurationText}</span>
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 md:shrink-0">
              {fpTracks.length > 0 && (
                <>
                  <button
                    type="button"
                    aria-label="Reproducir en aleatorio"
                    title="Reproducir en aleatorio"
                    onClick={() => void playCollection(fpTracks, { isPlaylist: true, forceShuffle: true })}
                    className="pm-icon-btn-hero pm-pressable inline-flex h-11 w-11 items-center justify-center"
                  >
                    <Shuffle className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    data-testid="friend-playlist-save-btn"
                    onClick={async () => {
                      const created = await createPlaylist(
                        fp.name,
                        fp.description || `Guardada de @${ownerUsername}`,
                        fpTracks
                      );
                      showToast(`«${created.name}» guardada en tu biblioteca`);
                      openLocalPlaylistDetail(created.id);
                    }}
                    className="pm-icon-btn-hero pm-pressable inline-flex h-11 items-center gap-1.5 px-1 text-xs font-semibold"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Guardar en biblioteca</span>
                  </button>
                  <button
                    type="button"
                    aria-label={isPlayingThisFp ? 'Pausar' : 'Reproducir'}
                    onClick={() => {
                      if (isPlayingThisFp) {
                        void togglePlayPause();
                      } else {
                        void playCollection(fpTracks, { isPlaylist: true });
                      }
                    }}
                    className="pm-pressable ml-auto flex h-[64px] w-[64px] items-center justify-center overflow-visible border-0 bg-transparent text-white drop-shadow-[0_6px_22px_rgba(0,0,0,0.65)] transition-transform duration-150 hover:scale-105 active:scale-90 focus:outline-none sm:ml-0 sm:h-[76px] sm:w-[76px]"
                  >
                    {isPlayingThisFp ? (
                      <RoundedPauseIcon className="h-[58px] w-[58px] sm:h-[70px] sm:w-[70px]" />
                    ) : (
                      <RoundedPlayIcon className="h-[58px] w-[58px] translate-x-[2px] sm:h-[70px] sm:w-[70px]" />
                    )}
                  </button>
                </>
              )}
            </div>
          </div>
        </section>

        {fpTracks.length > 0 && (
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/45" />
            <input
              type="search"
              value={playlistFilterQuery}
              onChange={(e) => setPlaylistFilterQuery(e.target.value)}
              placeholder="Buscar en esta playlist…"
              className="w-full rounded-full border border-white/[0.08] bg-white/[0.04] py-2 pl-9 pr-4 text-xs text-white placeholder:text-white/40 focus:border-white/25 focus:outline-none"
            />
          </div>
        )}

        {visibleFpTracks.length === 0 ? (
          <div className="pm-surface-card rounded-2xl border border-white/[0.07] bg-white/[0.02] p-8 text-center text-xs pm-text-secondary">
            {fpTracks.length === 0
              ? `Esta playlist pública de @${ownerUsername} está vacía por ahora.`
              : `No hay canciones que coincidan con «${playlistFilterQuery}».`}
          </div>
        ) : (
          <div data-testid="detail-tracklist-card" className="pm-tracklist-card">
            <VirtualizedTrackList
              listKey={`friend-${fp.id}`}
              items={visibleFpTracks}
              getKey={(t, idx) => `${t.id}-${idx}`}
              className="space-y-0.5"
              renderRow={(t, idx) => (
                <TrackListRow
                  track={t}
                  index={idx}
                  queueContext={fpTracks}
                />
              )}
            />
          </div>
        )}
      </div>
    );
  }

  const renderInviteCollaboratorsModal = (opts: {
    targetId: string;
    playlistName: string;
    shareCode?: string | null;
    memberIds: string[];
  }) => {
    if (!collabModalOpen) return null;
    const shareUrl = opts.shareCode ? buildPlaylistShareUrl(opts.shareCode) : '';
    const acceptedFriends = friends.filter((f) => f.status === 'accepted');
    const sb = getSyncSupabaseClient();
    return (
      <div className="fixed inset-0 z-[72] flex items-start justify-center px-3 pt-[max(1.25rem,var(--pm-safe-top,env(safe-area-inset-top)))] pb-[calc(1rem+var(--pm-keyboard-inset,0px))] sm:items-center sm:p-4">
        <div
          aria-hidden="true"
          onClick={() => setCollabModalOpen(false)}
          className="pm-spotlight-backdrop absolute inset-0 bg-black/70 backdrop-blur-sm"
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Invitar colaboradores"
          data-testid="invite-collaborators-modal"
          className="pm-glass-frosted-neutral pm-hud-dark pm-modal-pop relative z-10 max-h-[calc(var(--pm-vvh,100dvh)-2.5rem)] w-full max-w-md space-y-4 overflow-y-auto rounded-[24px] p-5 shadow-2xl pm-no-scrollbar sm:max-h-[88vh]"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-white">Invitar a «{opts.playlistName}»</h3>
              <p className="text-[11px] text-white/70">
                Cada amigo añadido verá la lista al instante en su Biblioteca
              </p>
            </div>
            <button
              type="button"
              aria-label="Cerrar modal de colaboradores"
              onClick={() => setCollabModalOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {shareUrl && (
            <div className="space-y-1.5 rounded-2xl border border-white/12 bg-white/[0.04] p-3">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-white/60">
                Enlace colaborativo
              </div>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1 truncate rounded-xl bg-black/35 px-3 py-2 font-mono text-[11px] text-white/85">
                  {shareUrl}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(shareUrl);
                    showToast('Enlace colaborativo copiado');
                  }}
                  className="shrink-0 rounded-full bg-white px-3.5 py-2 text-[11px] font-bold text-[#070709]"
                >
                  Copiar link
                </button>
              </div>
            </div>
          )}

          {/* Search any @usuario */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!sb || !collabUserQuery.trim()) return;
              setSearchingCollabUsers(true);
              try {
                const hits = await searchProfilesByUsername(sb, collabUserQuery, authState.userId);
                setCollabUserHits(hits);
              } finally {
                setSearchingCollabUsers(false);
              }
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={collabUserQuery}
              onChange={(e) => setCollabUserQuery(e.target.value)}
              placeholder="Buscar usuario por @apodo o nombre..."
              className="min-w-0 flex-1 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-xs text-white placeholder:text-white/45 focus:outline-none"
            />
            <button
              type="submit"
              disabled={searchingCollabUsers}
              className="rounded-full bg-white px-4 py-2 text-xs font-bold text-[#070709]"
            >
              {searchingCollabUsers ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Buscar'}
            </button>
          </form>

          {collabUserHits.length > 0 && (
            <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-2xl border border-white/10 bg-black/30 p-2">
              {collabUserHits.map((u) => {
                const isMember = opts.memberIds.includes(u.userId);
                return (
                  <div key={u.userId} className="flex items-center justify-between gap-2 px-1.5 py-1">
                    <div className="flex min-w-0 items-center gap-2">
                      <UserAvatar src={u.avatarUrl} name={u.displayName} size="sm" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-white">{u.displayName}</div>
                        <div className="truncate text-[10.5px] text-white/65">@{u.username}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isMember}
                      onClick={() => void inviteFriendToPlaylist(opts.targetId, u.userId)}
                      className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                        isMember
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-white text-[#070709]'
                      }`}
                    >
                      {isMember ? 'Miembro' : 'Añadir'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Accepted Friends Quick List */}
          <div className="space-y-1.5">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-white/60">
              Tus amigos ({acceptedFriends.length})
            </div>
            {acceptedFriends.length === 0 ? (
              <p className="rounded-xl bg-white/[0.03] px-3 py-3 text-center text-[11px] text-white/60">
                Añade amigos en la pestaña Social o busca arriba por @usuario.
              </p>
            ) : (
              <div className="max-h-44 space-y-1.5 overflow-y-auto">
                {acceptedFriends.map((f) => {
                  const isMember = opts.memberIds.includes(f.otherProfile.userId);
                  return (
                    <div
                      key={f.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.04] px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <UserAvatar
                          src={f.otherProfile.avatarUrl}
                          name={f.otherProfile.displayName}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-white">
                            {f.otherProfile.displayName}
                          </div>
                          <div className="truncate text-[10.5px] text-white/65">
                            @{f.otherProfile.username}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isMember}
                        onClick={() =>
                          void inviteFriendToPlaylist(opts.targetId, f.otherProfile.userId)
                        }
                        className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold ${
                          isMember
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-white text-[#070709]'
                        }`}
                      >
                        {isMember ? 'Miembro' : 'Invitar'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderPlaylistHeroCard = (opts: {
    kind: 'local' | 'shared';
    id: string;
    name: string;
    description: string;
    badgeLabel: string;
    badgeCollab?: boolean;
    tracks: Track[];
    coverUrl?: string | null;
    collageUrls?: string[] | null;
    bannerUrl?: string | null;
    bannerEnabled: boolean;
    seed: number;
    actionsRow: React.ReactNode;
    titleContent: React.ReactNode;
  }) => {
    const firstTrackThumb = opts.tracks[0]?.thumbnailHighUrl ?? opts.tracks[0]?.thumbnailUrl ?? '';
    const coverInfo = resolvePlaylistCoverInfo(
      {
        id: opts.id,
        name: opts.name,
        coverUrl: opts.coverUrl,
        collageUrls: opts.collageUrls,
        coverStyleSeed: opts.seed,
        tracks: opts.tracks,
      },
      {
        ...(opts.coverUrl !== undefined ? { coverUrl: opts.coverUrl } : {}),
        ...(opts.collageUrls !== undefined ? { collageUrls: opts.collageUrls } : {}),
        coverStyleSeed: opts.seed,
      }
    );
    const hasCustomBanner = Boolean(opts.bannerUrl);
    const resolvedBanner = opts.bannerUrl || coverInfo.url || firstTrackThumb;
    const durText = formatPlaylistDuration(
      opts.tracks.reduce((acc, t) => acc + (t.durationSec || 0), 0)
    );
    const isBannerAutoFromCover = !hasCustomBanner && Boolean(coverInfo.url || firstTrackThumb);
    const cleanDesc = (opts.description ?? '').trim();
    const showDesc = Boolean(cleanDesc) && !/^creada en pmusic$/i.test(cleanDesc);

    const renderCoverButton = (sizeClass: string) => (
      <div className={`group relative ${sizeClass} shrink-0 overflow-hidden`}>
        <PlaylistCoverArt
          coverInfo={coverInfo}
          title={opts.name}
          artistName={opts.tracks[0]?.artists[0]?.name}
          variant="card"
          iconClassName="h-9 w-9"
        />
        <button
          type="button"
          aria-label="Personalizar portada y banner"
          onClick={() => openPlaylistAppearanceModal(opts.kind, opts.id)}
          className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/55 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
        >
          <Palette className="h-5 w-5 text-white" />
          <span className="hidden text-[10px] font-bold text-white sm:inline">Personalizar</span>
        </button>
      </div>
    );

    const renderStatsRow = (mutedClass: string) => (
      <div
        className={`tabular-nums flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 text-[12px] font-medium sm:text-[13px] ${mutedClass}`}
      >
        <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          <Music2 className="h-3.5 w-3.5 shrink-0 opacity-70" />
          <span>
            {opts.tracks.length} {opts.tracks.length === 1 ? 'pista' : 'pistas'}
          </span>
        </span>
        {durText && (
          <>
            <span aria-hidden="true" className="shrink-0 opacity-35">•</span>
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              <Clock className="h-3.5 w-3.5 shrink-0 opacity-70" />
              <span>{durText}</span>
            </span>
          </>
        )}
      </div>
    );

    if (!opts.bannerEnabled) {
      return (
        <div
          data-surface="content"
          data-testid="playlist-classic-header"
          className="pm-surface-card @container relative rounded-[20px] p-4 sm:p-6"
        >
          <div className="flex flex-col gap-4 @[700px]:flex-row @[700px]:items-end @[700px]:justify-between">
            <div className="flex min-w-0 flex-1 flex-row items-center gap-3.5 sm:items-end sm:gap-6">
              {renderCoverButton(
                'h-[104px] w-[104px] shrink-0 rounded-[14px] shadow-[0_18px_40px_rgba(0,0,0,0.45)] sm:h-36 sm:w-36 sm:rounded-[16px] @[700px]:h-40 @[700px]:w-40'
              )}
              <div className="min-w-0 flex-1 space-y-1 sm:space-y-1.5">
                <div
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[10.5px] font-bold uppercase tracking-[0.14em] ${
                    opts.badgeCollab ? 'text-emerald-400' : 'pm-text-tertiary'
                  }`}
                >
                  {opts.badgeCollab && <Users className="h-3 w-3 shrink-0" />}
                  <span>{opts.badgeLabel}</span>
                </div>
                {opts.titleContent}
                {showDesc && <p className="truncate text-xs pm-text-secondary">{cleanDesc}</p>}
                {renderStatsRow('pm-text-secondary')}
              </div>
            </div>
            {opts.actionsRow}
          </div>
        </div>
      );
    }

    return (
      <section
        data-surface="content"
        data-testid="playlist-hero-banner"
        className="@container relative -mx-2.5 flex min-h-[260px] flex-col justify-end overflow-hidden bg-[var(--pm-bg-stage)] px-4 pt-[calc(5rem+var(--pm-safe-top,env(safe-area-inset-top)))] pb-5 sm:-mx-4 sm:min-h-[340px] sm:px-5 sm:pt-10 sm:pb-7 md:-mx-5 xl:-mx-7 xl:px-7"
      >
        {resolvedBanner &&
          (isBannerAutoFromCover ? (
            renderCharacteristicHeroBackdrop(heroTintRgb)
          ) : (
            <img
              src={optimizeArtworkUrl(resolvedBanner, 'banner')}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full scale-[1.02] object-cover object-[50%_25%] opacity-90"
            />
          ))}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, transparent 0%, color-mix(in srgb, var(--pm-bg-stage) 44%, transparent) 56%, color-mix(in srgb, var(--pm-bg-stage) 88%, transparent) 84%, var(--pm-bg-stage) 100%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, color-mix(in srgb, var(--pm-bg-stage) 55%, transparent) 0%, transparent 60%)',
          }}
        />

        <div className="relative z-10 flex flex-col gap-4 @[700px]:flex-row @[700px]:items-end @[700px]:justify-between">
          <div className="flex min-w-0 flex-1 flex-row items-center gap-3.5 sm:items-end sm:gap-6">
            {renderCoverButton(
              'h-[104px] w-[104px] shrink-0 rounded-[14px] shadow-[0_22px_50px_rgba(0,0,0,0.62)] ring-1 ring-white/15 sm:h-36 sm:w-36 sm:rounded-[16px] @[700px]:h-40 @[700px]:w-40'
            )}
            <div className="min-w-0 flex-1 space-y-1 sm:space-y-1.5">
              <div
                className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[10.5px] font-bold uppercase tracking-[0.14em] ${
                  opts.badgeCollab ? 'text-emerald-300' : 'text-white/65'
                }`}
              >
                {opts.badgeCollab && <Users className="h-3 w-3 shrink-0" />}
                <span>{opts.badgeLabel}</span>
              </div>
              {opts.titleContent}
              {showDesc && (
                <p className="truncate text-xs font-medium text-white/75 sm:text-sm drop-shadow">
                  {cleanDesc}
                </p>
              )}
              {renderStatsRow('text-white/70')}
            </div>
          </div>

          {opts.actionsRow}
        </div>
      </section>
    );
  };

  if (activeDetailView.kind === 'shared_playlist') {
    const sharedPl = sharedPlaylists.find((p) => p.id === activeDetailView.sharedId);
    if (!sharedPl) return null;
    const spApp = playlistAppearances[sharedPl.id];
    const isAddOpen = addFinderOverride ?? false;
    const isDownloadingThis = playlistDownloadProgress?.playlistId === sharedPl.id;
    const allDownloaded =
      sharedPl.tracks.length > 0 &&
      sharedPl.tracks.every((t) => offlineDownloads[t.id] === 'downloaded');
    const suggestedSharedAdds = (
      addSearchQuery.trim()
        ? addSearchResults
        : isAddOpen
          ? usePMusicStore.getState().searchResults.songs.slice(0, 8)
          : []
    ).filter((t) => !sharedPl.tracks.some((ex) => ex.id === t.id));

    return (
      <div className="pm-page-enter space-y-6">
        {renderPlaylistHeroCard({
          kind: 'shared',
          id: sharedPl.id,
          name: sharedPl.name,
          description:
            sharedPl.description || 'Playlist colaborativa · Cada canción muestra quién la añadió',
          badgeLabel: sharedPl.kind === 'blend' ? 'BLEND' : 'LISTA COLABORATIVA',
          badgeCollab: true,
          tracks: sharedPl.tracks,
          coverUrl:
            spApp && 'coverUrl' in spApp ? spApp.coverUrl : sharedPl.coverUrl,
          collageUrls: spApp?.collageUrls,
          bannerUrl: spApp && 'bannerUrl' in spApp ? spApp.bannerUrl : null,
          bannerEnabled: spApp?.bannerEnabled ?? true,
          seed: spApp?.coverStyleSeed ?? 0,
          titleContent: (
            <h1 className="min-w-0 break-words text-[clamp(1.45rem,3.6cqw,3rem)] font-black leading-[1.08] tracking-tight text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)]">
              {sharedPl.name}
            </h1>
          ),
          actionsRow: (
            <div
              data-testid="detail-hero-actions"
              className="relative flex w-full shrink-0 flex-row-reverse flex-wrap items-center justify-end gap-2 self-start sm:gap-3 @[700px]:w-auto @[700px]:flex-row @[700px]:self-end @[700px]:pb-0.5"
            >
              <HeroIconAction
                label={
                  isDownloadingThis
                    ? `Descargando ${playlistDownloadProgress.completed} de ${playlistDownloadProgress.total}`
                    : allDownloaded
                      ? 'Descargada offline'
                      : 'Descargar offline'
                }
                tooltip={
                  isDownloadingThis
                    ? `Descargando ${playlistDownloadProgress.completed}/${playlistDownloadProgress.total}`
                    : allDownloaded
                      ? 'Descargada offline'
                      : 'Descargar para escuchar sin conexión'
                }
                disabled={sharedPl.tracks.length === 0}
                badge={
                  isDownloadingThis
                    ? `${playlistDownloadProgress.completed}/${playlistDownloadProgress.total}`
                    : null
                }
                onClick={() => {
                  if (isDownloadingThis) cancelPlaylistDownload();
                  else void downloadPlaylistOffline(sharedPl.id, sharedPl.tracks, sharedPl.name);
                }}
                className="text-white/85 drop-shadow-[0_3px_12px_rgba(0,0,0,0.6)] hover:text-white"
              >
                <AnimatedDownloadIcon
                  status={isDownloadingThis ? 'downloading' : allDownloaded ? 'downloaded' : 'idle'}
                  size="lg"
                />
              </HeroIconAction>

              <HeroIconAction
                label="Añadir canciones"
                tooltip={isAddOpen ? 'Ocultar buscador' : 'Añadir canciones'}
                pressed={isAddOpen}
                onClick={() => setAddFinderOverride(!isAddOpen)}
                className={`drop-shadow-[0_3px_12px_rgba(0,0,0,0.6)] ${
                  isAddOpen ? 'text-white' : 'text-white/85 hover:text-white'
                }`}
              >
                <Plus
                  strokeWidth={2.4}
                  className={`h-6 w-6 transition-transform duration-200 sm:h-7 sm:w-7 ${
                    isAddOpen ? 'rotate-45' : ''
                  }`}
                />
              </HeroIconAction>

              <HeroIconAction
                label="Invitar colaboradores"
                tooltip="Invitar / Compartir enlace"
                onClick={() => setCollabModalOpen(true)}
                className="text-emerald-300/90 drop-shadow-[0_3px_12px_rgba(0,0,0,0.6)] hover:text-emerald-200 hover:drop-shadow-[0_0_12px_rgba(52,211,153,0.65)]"
              >
                <UserPlus className="h-6 w-6 sm:h-7 sm:w-7" />
              </HeroIconAction>

              <span aria-hidden="true" className="mx-0.5 h-6 w-px bg-white/15" />

              <HeroIconAction
                dataTestId="playlist-more-actions-btn"
                label="Más acciones de playlist"
                tooltip="Más opciones"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  const menuX =
                    typeof window !== 'undefined' && window.innerWidth < 768
                      ? Math.max(12, Math.min(r.left, window.innerWidth - 262))
                      : Math.max(12, r.right - 250);
                  openPlaylistContextMenu('shared', sharedPl.id, menuX, r.bottom + 8);
                }}
                className="text-white/75 drop-shadow-[0_3px_12px_rgba(0,0,0,0.6)] hover:text-white"
              >
                <MoreHorizontal className="h-6 w-6 sm:h-7 sm:w-7" />
              </HeroIconAction>

              <button
                type="button"
                aria-label={
                  isPlaying &&
                  currentTrack &&
                  sharedPl.tracks.some((t) => t.id === currentTrack.id)
                    ? 'Pausar'
                    : 'Reproducir'
                }
                title={
                  isPlaying &&
                  currentTrack &&
                  sharedPl.tracks.some((t) => t.id === currentTrack.id)
                    ? 'Pausar'
                    : shuffleEnabled || alwaysShuffle
                      ? 'Reproducir en aleatorio'
                      : 'Reproducir'
                }
                onClick={() => {
                  if (
                    isPlaying &&
                    currentTrack &&
                    sharedPl.tracks.some((t) => t.id === currentTrack.id)
                  ) {
                    void togglePlayPause();
                  } else if (sharedPl.tracks.length > 0) {
                    void playCollection(sharedPl.tracks, { isPlaylist: true });
                  }
                }}
                className="pm-pressable mr-1 flex h-[72px] w-[72px] items-center justify-center overflow-visible border-0 bg-transparent text-white drop-shadow-[0_6px_22px_rgba(0,0,0,0.65)] transition-transform duration-150 hover:scale-105 active:scale-90 focus:outline-none sm:h-[86px] sm:w-[86px] md:ml-1 md:mr-0"
              >
                {isPlaying &&
                currentTrack &&
                sharedPl.tracks.some((t) => t.id === currentTrack.id) ? (
                  <RoundedPauseIcon className="h-[64px] w-[64px] sm:h-[78px] sm:w-[78px]" />
                ) : (
                  <RoundedPlayIcon className="h-[64px] w-[64px] translate-x-[2px] sm:h-[78px] sm:w-[78px]" />
                )}
              </button>
            </div>
          ),
        })}

        {(() => {
          return (
            <>
              {sharedPl.tracks.length > 0 && (
                <div className="mb-2 flex items-center gap-2 sm:justify-between">
                  <div className="relative min-w-0 flex-1 sm:max-w-[300px]">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 pm-text-tertiary" />
                    <input
                      type="text"
                      value={playlistFilterQuery}
                      onChange={(e) => setPlaylistFilterQuery(e.target.value)}
                      placeholder="Filtrar canciones..."
                      data-testid="playlist-filter-input"
                      className="pm-input w-full rounded-full py-1.5 pl-8 pr-7 text-xs"
                    />
                    {playlistFilterQuery && (
                      <button
                        type="button"
                        aria-label="Limpiar filtro"
                        onClick={() => setPlaylistFilterQuery('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 pm-text-tertiary hover:pm-text-primary"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <PlaylistSortControl mode={playlistSortMode} onChange={setPlaylistSortMode} />
                </div>
              )}

              <div className="space-y-0.5">
                {sharedPl.tracks.length === 0 ? (
                  <div className="pm-surface-card pm-no-hover rounded-[14px] border-dashed p-8 text-center text-xs pm-text-secondary">
                    Esta lista colaborativa está vacía. Busca canciones abajo o invita a tus amigos.
                  </div>
                ) : sharedViewRows.length === 0 ? (
                  <div className="pm-surface-card pm-no-hover rounded-[14px] p-6 text-center text-xs pm-text-secondary">
                    Ninguna canción coincide con «{playlistFilterQuery}»
                  </div>
                ) : (
                  <div data-testid="detail-tracklist-card" className="pm-tracklist-card">
                    <VirtualizedTrackList
                      listKey={`shared-${sharedPl.id}`}
                      items={sharedViewRows}
                      getKey={({ track: t, originalIndex }) => `${t.id}-${originalIndex}`}
                      className="space-y-0.5"
                      renderRow={({ track: t, originalIndex }) => (
                        <div className="group flex items-center gap-1">
                          <div className="min-w-0 flex-1">
                            <TrackListRow
                              track={t}
                              index={originalIndex}
                              queueContext={sharedQueue}
                              showAddedBy
                            />
                          </div>
                          {(sharedPl.ownerId === authState.userId || t.addedBy?.userId === authState.userId) && (
                            <button
                              type="button"
                              aria-label={`Quitar ${t.title}`}
                              onClick={() => void removeTrackFromCollaborativePlaylist(sharedPl.id, t.id)}
                              className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-full pm-text-tertiary hover:bg-rose-500/15 hover:text-rose-400 group-hover:flex"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      )}
                    />
                  </div>
                )}
              </div>
            </>
          );
        })()}

        {isAddOpen && (
          <section data-surface="content" className="pm-surface-card pm-no-hover space-y-4 rounded-[16px] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-bold pm-text-primary">
                  Añadir canciones a «{sharedPl.name}»
                </h2>
                <p className="text-xs pm-text-tertiary">
                  Se guardarán en vivo para todos los colaboradores
                </p>
              </div>
            </div>
            <div className="pm-input flex items-center gap-2.5 rounded-full px-4 py-2">
              <Search className="h-4 w-4 pm-text-secondary" />
              <input
                type="search"
                aria-label="Buscar canciones para lista colaborativa"
                placeholder="Buscar canciones o artistas para añadir..."
                value={addSearchQuery}
                onChange={async (e) => {
                  const q = e.target.value;
                  setAddSearchQuery(q);
                  if (q.trim().length >= 2) {
                    setIsSearchingAdd(true);
                    const found = await searchTracksForPlaylist(q);
                    setAddSearchResults(found);
                    setIsSearchingAdd(false);
                  } else {
                    setAddSearchResults([]);
                  }
                }}
                className="flex-1 bg-transparent text-xs pm-text-primary placeholder:pm-text-tertiary focus:outline-none"
              />
              {isSearchingAdd && <Loader2 className="h-4 w-4 animate-spin pm-text-secondary" />}
            </div>
            <div className="space-y-1">
              {suggestedSharedAdds.slice(0, 6).map((t) => (
                <div
                  key={`add-sp-${t.id}`}
                  className="pm-hover flex items-center justify-between gap-3 rounded-[10px] px-2.5 py-2"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <img src={t.thumbnailUrl} alt="" className="h-10 w-10 shrink-0 rounded-[7px] object-cover" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] font-medium pm-text-primary">{t.title}</div>
                      <div className="truncate text-xs pm-text-tertiary">
                        {t.artists.map((a) => a.name).join(', ')}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void addTrackToCollaborativePlaylist(sharedPl.id, t)}
                    className="pm-btn-secondary inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Añadir</span>
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {renderInviteCollaboratorsModal({
          targetId: sharedPl.id,
          playlistName: sharedPl.name,
          shareCode: sharedPl.shareCode,
          memberIds: sharedPl.memberIds,
        })}
      </div>
    );
  }

  const localPl = playlists.find((p) => p.id === activeDetailView.playlistId);
  if (!localPl) return null;

  const dismissedSet = new Set(dismissedPlaylistRecs[localPl.id] ?? []);
  const skippedSet = new Set(sessionSkippedIds);
  const plOwnedIds = new Set(localPl.tracks.map((t) => t.id));
  const plOwnedKeys = new Set(
    localPl.tracks.map(
      (t) => `${t.title.trim().toLowerCase()}::${(t.artists[0]?.name ?? '').trim().toLowerCase()}`
    )
  );
  const visibleRecs = recPool
    .filter((t) => {
      if (plOwnedIds.has(t.id) || dismissedSet.has(t.id) || skippedSet.has(t.id)) return false;
      const k = `${t.title.trim().toLowerCase()}::${(t.artists[0]?.name ?? '').trim().toLowerCase()}`;
      return !plOwnedKeys.has(k);
    })
    .slice(0, 6);

  const handleReloadPlaylistRecs = async () => {
    const shownIds = visibleRecs.map((t) => t.id);
    const nextSkipped = Array.from(new Set([...sessionSkippedIds, ...shownIds]));
    setSessionSkippedIds(nextSkipped);
    setIsLoadingRecs(true);
    const fresh = await fetchPlaylistRecommendations(localPl.id, {
      excludeIds: [...nextSkipped, ...recPool.map((t) => t.id)],
    });
    setRecPool(fresh);
    setIsLoadingRecs(false);
  };

  const handleAddRecommendedTrack = async (track: Track) => {
    const remaining = recPool.filter((item) => item.id !== track.id);
    setRecPool(remaining);
    await addTrackToPlaylist(localPl.id, track);
    if (remaining.length < 6 && localPl.tracks.length >= 10) {
      const fresh = await fetchPlaylistRecommendations(localPl.id, {
        seedTrack: track,
        excludeIds: [
          ...sessionSkippedIds,
          ...remaining.map((x) => x.id),
          ...localPl.tracks.map((x) => x.id),
          track.id,
        ],
      });
      setRecPool((prev) => {
        const seen = new Set([...prev.map((x) => x.id), track.id]);
        return [...prev, ...fresh.filter((x) => !seen.has(x.id))];
      });
    }
  };

  const handleDismissRecommendedTrack = async (track: Track) => {
    dismissPlaylistRecommendation(localPl.id, track.id);
    const remaining = recPool.filter((item) => item.id !== track.id);
    setRecPool(remaining);
    if (remaining.length < 8 && localPl.tracks.length >= 10) {
      const fresh = await fetchPlaylistRecommendations(localPl.id, {
        excludeIds: [...sessionSkippedIds, ...remaining.map((x) => x.id), track.id],
      });
      setRecPool((prev) => {
        const seen = new Set([...prev.map((x) => x.id), track.id]);
        return [...prev, ...fresh.filter((x) => !seen.has(x.id))];
      });
    }
  };

  const isAddFinderOpen = addFinderOverride ?? false;
  const suggestedAdds = (
    addSearchQuery.trim()
      ? addSearchResults
      : isAddFinderOpen
        ? usePMusicStore.getState().searchResults.songs.slice(0, 8)
        : []
  ).filter((t) => !localPl.tracks.some((ex) => ex.id === t.id));

  const localApp = playlistAppearances[localPl.id];
  const isDownloadingThis = playlistDownloadProgress?.playlistId === localPl.id;
  const allDownloaded =
    localPl.tracks.length > 0 &&
    localPl.tracks.every((t) => offlineDownloads[t.id] === 'downloaded');

  const linkedShared = localPl.shareCode
    ? sharedPlaylists.find(
        (s) => s.shareCode?.toUpperCase() === localPl.shareCode?.toUpperCase()
      ) ?? null
    : null;

  return (
    <div className="pm-page-enter space-y-6">
      {renderPlaylistHeroCard({
        kind: 'local',
        id: localPl.id,
        name: localPl.name,
        description: localPl.description ?? '',
        badgeLabel: localPl.isCollaborative ? 'COLABORATIVA' : 'TU PLAYLIST',
        badgeCollab: Boolean(localPl.isCollaborative),
        tracks: localPl.tracks,
        coverUrl:
          localApp && 'coverUrl' in localApp ? localApp.coverUrl : localPl.coverUrl,
        collageUrls: localApp?.collageUrls ?? localPl.collageUrls,
        bannerUrl:
          localApp && 'bannerUrl' in localApp ? localApp.bannerUrl : localPl.bannerUrl,
        bannerEnabled: localApp?.bannerEnabled ?? localPl.bannerEnabled ?? true,
        seed: localApp?.coverStyleSeed ?? localPl.coverStyleSeed ?? 0,
        titleContent: isEditingName ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (editingName.trim()) {
                await renamePlaylist(localPl.id, editingName.trim());
                showToast('Nombre actualizado');
              }
              setIsEditingName(false);
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              autoFocus
              aria-label="Nuevo nombre de playlist"
              value={editingName}
              onChange={(e) => setEditingName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setIsEditingName(false);
              }}
              className="pm-input rounded-full px-4 py-1.5 text-lg font-bold"
            />
            <button
              type="submit"
              className="pm-btn-primary rounded-full px-4 py-1.5 text-xs font-bold"
            >
              Guardar
            </button>
            <button
              type="button"
              onClick={() => setIsEditingName(false)}
              className="pm-btn-secondary rounded-full px-3.5 py-1.5 text-xs font-semibold"
            >
              Cancelar
            </button>
          </form>
        ) : (
          <div className="flex min-w-0 items-center gap-1.5">
            <h1
              onClick={() => {
                setEditingName(localPl.name);
                setIsEditingName(true);
              }}
              title="Pulsa para renombrar"
              className="min-w-0 break-words cursor-pointer text-[clamp(1.45rem,3.6cqw,3rem)] font-black leading-[1.08] tracking-tight pm-text-primary drop-shadow-[0_4px_18px_rgba(0,0,0,0.45)] hover:opacity-90"
            >
              {localPl.name}
            </h1>
            <button
              type="button"
              aria-label="Editar nombre de playlist"
              onClick={() => {
                setEditingName(localPl.name);
                setIsEditingName(true);
              }}
              className="pm-hover shrink-0 rounded-full p-1.5 pm-text-tertiary hover:text-[var(--pm-text-primary)]"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>
        ),
        actionsRow: (
          <div
            data-testid="detail-hero-actions"
            className="relative flex w-full shrink-0 flex-row-reverse flex-wrap items-center justify-end gap-2 self-start sm:gap-3 @[700px]:w-auto @[700px]:flex-row @[700px]:self-end @[700px]:pb-0.5"
          >
            <HeroIconAction
              label={
                isDownloadingThis
                  ? `Descargando ${playlistDownloadProgress.completed} de ${playlistDownloadProgress.total}`
                  : allDownloaded
                    ? 'Descargada offline'
                    : 'Descargar offline'
              }
              tooltip={
                isDownloadingThis
                  ? `Descargando ${playlistDownloadProgress.completed}/${playlistDownloadProgress.total}`
                  : allDownloaded
                    ? 'Descargada offline'
                    : 'Descargar para escuchar sin conexión'
              }
              disabled={localPl.tracks.length === 0}
              badge={
                isDownloadingThis
                  ? `${playlistDownloadProgress.completed}/${playlistDownloadProgress.total}`
                  : null
              }
              onClick={() => {
                if (isDownloadingThis) cancelPlaylistDownload();
                else void downloadPlaylistOffline(localPl.id, localPl.tracks, localPl.name);
              }}
              className="text-white/85 drop-shadow-[0_3px_12px_rgba(0,0,0,0.6)] hover:text-white"
            >
              <AnimatedDownloadIcon
                status={isDownloadingThis ? 'downloading' : allDownloaded ? 'downloaded' : 'idle'}
                size="lg"
              />
            </HeroIconAction>

            <HeroIconAction
              dataTestId="playlist-add-songs-btn"
              label="Añadir canciones"
              tooltip={isAddFinderOpen ? 'Ocultar buscador' : 'Añadir canciones'}
              pressed={isAddFinderOpen}
              onClick={() => setAddFinderOverride(!isAddFinderOpen)}
              className={`drop-shadow-[0_3px_12px_rgba(0,0,0,0.6)] ${
                isAddFinderOpen ? 'text-white' : 'text-white/85 hover:text-white'
              }`}
            >
              <Plus
                strokeWidth={2.4}
                className={`h-6 w-6 transition-transform duration-200 sm:h-7 sm:w-7 ${
                  isAddFinderOpen ? 'rotate-45' : ''
                }`}
              />
            </HeroIconAction>

            {localPl.isCollaborative && (
              <HeroIconAction
                label="Colaborativa · Invitar"
                tooltip="Invitar colaboradores"
                onClick={() => setCollabModalOpen(true)}
                className="text-emerald-300/90 drop-shadow-[0_3px_12px_rgba(0,0,0,0.6)] hover:text-emerald-200 hover:drop-shadow-[0_0_12px_rgba(52,211,153,0.65)]"
              >
                <Users className="h-6 w-6 sm:h-7 sm:w-7" />
              </HeroIconAction>
            )}

            <span aria-hidden="true" className="mx-0.5 h-6 w-px bg-white/15" />

            <HeroIconAction
              dataTestId="playlist-more-actions-btn"
              label="Más acciones de playlist"
              tooltip="Más opciones"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const menuX =
                  typeof window !== 'undefined' && window.innerWidth < 768
                    ? Math.max(12, Math.min(r.left, window.innerWidth - 262))
                    : Math.max(12, r.right - 250);
                openPlaylistContextMenu('local', localPl.id, menuX, r.bottom + 8);
              }}
              className="text-white/75 drop-shadow-[0_3px_12px_rgba(0,0,0,0.6)] hover:text-white"
            >
              <MoreHorizontal className="h-6 w-6 sm:h-7 sm:w-7" />
            </HeroIconAction>

            <button
              type="button"
              aria-label={
                isPlaying &&
                currentTrack &&
                localPl.tracks.some((t) => t.id === currentTrack.id)
                  ? 'Pausar'
                  : 'Reproducir'
              }
              title={
                isPlaying &&
                currentTrack &&
                localPl.tracks.some((t) => t.id === currentTrack.id)
                  ? 'Pausar'
                  : shuffleEnabled || alwaysShuffle
                    ? 'Reproducir en aleatorio'
                    : 'Reproducir'
              }
              onClick={() => {
                if (
                  isPlaying &&
                  currentTrack &&
                  localPl.tracks.some((t) => t.id === currentTrack.id)
                ) {
                  void togglePlayPause();
                } else if (localPl.tracks.length > 0) {
                  recordPlaylistPlay(localPl);
                  void playCollection(localPl.tracks, { isPlaylist: true });
                }
              }}
              className="pm-pressable mr-1 flex h-[72px] w-[72px] items-center justify-center overflow-visible border-0 bg-transparent text-white drop-shadow-[0_6px_22px_rgba(0,0,0,0.65)] transition-transform duration-150 hover:scale-105 active:scale-90 focus:outline-none sm:h-[86px] sm:w-[86px] md:ml-1 md:mr-0"
            >
              {isPlaying &&
              currentTrack &&
              localPl.tracks.some((t) => t.id === currentTrack.id) ? (
                <RoundedPauseIcon className="h-[64px] w-[64px] sm:h-[78px] sm:w-[78px]" />
              ) : (
                <RoundedPlayIcon className="h-[64px] w-[64px] translate-x-[2px] sm:h-[78px] sm:w-[78px]" />
              )}
            </button>
          </div>
        ),
      })}

      {/* Playlist Tracks Dropzone + Reorder */}
      {(() => {
        const dupInfo = localDupInfo;
        const allowManualReorder =
          playlistSortMode === 'custom' && !playlistFilterQuery.trim();
        return (
          <>
            {localPl.tracks.length > 0 && (
              <div className="flex items-center gap-2 sm:justify-between">
                <div className="relative min-w-0 flex-1 sm:max-w-[300px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 pm-text-tertiary" />
                  <input
                    type="text"
                    value={playlistFilterQuery}
                    onChange={(e) => setPlaylistFilterQuery(e.target.value)}
                    placeholder="Filtrar canciones..."
                    data-testid="playlist-filter-input"
                    className="pm-input w-full rounded-full py-1.5 pl-8 pr-7 text-xs"
                  />
                  {playlistFilterQuery && (
                    <button
                      type="button"
                      aria-label="Limpiar filtro"
                      onClick={() => setPlaylistFilterQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 pm-text-tertiary hover:pm-text-primary"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <PlaylistSortControl mode={playlistSortMode} onChange={setPlaylistSortMode} />
              </div>
            )}

            {dupInfo.duplicateCount > 0 && (
              <div
                data-testid="playlist-duplicates-banner"
                className="flex flex-col gap-2 rounded-[14px] bg-[var(--pm-bg-input)] px-3.5 py-2.5 text-xs pm-text-primary"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />
                    <span className="font-semibold">
                      {dupInfo.duplicateCount === 1
                        ? 'Hay 1 canción duplicada en esta playlist'
                        : `Hay ${dupInfo.duplicateCount} canciones duplicadas en esta playlist`}
                    </span>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="playlist-review-duplicates-btn"
                      onClick={() => {
                        const defaultToRemove: number[] = [];
                        for (const grp of dupInfo.duplicateGroups) {
                          for (const occ of grp.occurrences) {
                            if (!occ.isFirst) defaultToRemove.push(occ.index);
                          }
                        }
                        setDupRemoveIndices(defaultToRemove);
                        setDuplicatesModalOpen(true);
                      }}
                      className="rounded-full bg-[var(--pm-bg-hover)] px-3 py-1 text-[11px] font-bold pm-text-primary transition hover:brightness-110"
                    >
                      Revisar repetidas ({dupInfo.duplicateGroups.length})
                    </button>
                    <button
                      type="button"
                      data-testid="playlist-clean-duplicates-btn"
                      onClick={() => void removePlaylistDuplicates(localPl.id)}
                      className="rounded-full bg-amber-500/20 px-3 py-1 text-[11px] font-bold text-amber-500 transition hover:bg-amber-500/30"
                    >
                      Quitar todas
                    </button>
                  </div>
                </div>
                {dupInfo.duplicateGroups.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-[11px] pm-text-secondary">
                    {dupInfo.duplicateGroups.slice(0, 6).map((g) => (
                      <span
                        key={g.key}
                        className="inline-flex max-w-full items-center gap-1 rounded-full bg-[var(--pm-bg-surface)] px-2.5 py-0.5"
                      >
                        <span className="truncate font-semibold pm-text-primary">{g.title}</span>
                        <span className="truncate opacity-75">— {g.artist}</span>
                        <span className="shrink-0 font-bold text-amber-500">×{g.count}</span>
                      </span>
                    ))}
                    {dupInfo.duplicateGroups.length > 6 && (
                      <button
                        type="button"
                        onClick={() => {
                          const defaultToRemove: number[] = [];
                          for (const grp of dupInfo.duplicateGroups) {
                            for (const occ of grp.occurrences) {
                              if (!occ.isFirst) defaultToRemove.push(occ.index);
                            }
                          }
                          setDupRemoveIndices(defaultToRemove);
                          setDuplicatesModalOpen(true);
                        }}
                        className="inline-flex items-center rounded-full bg-[var(--pm-bg-surface)] px-2.5 py-0.5 font-semibold text-amber-500 underline-offset-2 hover:underline"
                      >
                        Ver las {dupInfo.duplicateGroups.length} repetidas…
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {duplicatesModalOpen && dupInfo.duplicateCount > 0 && typeof document !== 'undefined' && createPortal(
              <div className="fixed inset-0 z-[9999] flex items-end justify-center p-0 sm:items-center sm:p-4">
                <div
                  aria-hidden="true"
                  onClick={() => setDuplicatesModalOpen(false)}
                  className="pm-spotlight-backdrop absolute inset-0 bg-black/75 backdrop-blur-sm"
                />
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Revisar canciones repetidas"
                  data-testid="playlist-duplicates-modal"
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setDuplicatesModalOpen(false);
                  }}
                  className="pm-modal-pop relative z-10 flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[24px] bg-[var(--pm-bg-surface)] px-5 pt-5 pb-[max(1.75rem,calc(1.25rem+var(--pm-safe-bottom,env(safe-area-inset-bottom))))] shadow-[0_28px_80px_rgba(0,0,0,0.85)] sm:rounded-[22px] sm:p-5 pm-text-primary"
                >
                  <div className="flex items-start justify-between gap-3 pb-3.5">
                    <div className="min-w-0">
                      <h3 className="truncate text-[17px] font-black leading-tight pm-text-primary">
                        Canciones repetidas en «{localPl.name}»
                      </h3>
                      <p className="mt-1 text-xs pm-text-secondary">
                        {dupInfo.duplicateGroups.length}{' '}
                        {dupInfo.duplicateGroups.length === 1 ? 'tema repetido' : 'temas repetidos'} ·{' '}
                        <span className="font-semibold pm-text-primary">
                          {dupRemoveIndices.length} copias marcadas para eliminar
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Cerrar modal de repetidas"
                      onClick={() => setDuplicatesModalOpen(false)}
                      className="pm-pressable flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--pm-bg-input)] pm-text-secondary transition hover:bg-[var(--pm-bg-hover)] hover:pm-text-primary"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const extra: number[] = [];
                          for (const grp of dupInfo.duplicateGroups) {
                            for (const occ of grp.occurrences) {
                              if (!occ.isFirst) extra.push(occ.index);
                            }
                          }
                          setDupRemoveIndices(extra);
                        }}
                        className="pm-pressable rounded-full bg-[var(--pm-bg-input)] px-3 py-1.5 text-[11px] font-semibold pm-text-primary transition hover:bg-[var(--pm-bg-hover)]"
                      >
                        Dejar solo 1 de cada
                      </button>
                      <button
                        type="button"
                        onClick={() => setDupRemoveIndices([])}
                        className="pm-pressable rounded-full bg-[var(--pm-bg-input)] px-3 py-1.5 text-[11px] font-semibold pm-text-secondary transition hover:bg-[var(--pm-bg-hover)] hover:pm-text-primary"
                      >
                        Desmarcar todo
                      </button>
                    </div>
                  </div>

                  <div
                    ref={dupScrollRef}
                    data-testid="duplicates-scroll-list"
                    className="min-h-0 flex-1 overflow-y-auto pr-0.5 pm-no-scrollbar"
                  >
                    <VirtualizedTrackList
                      listKey={`dups-${localPl.id}-${dupInfo.duplicateGroups.length}`}
                      items={dupInfo.duplicateGroups}
                      scrollContainerRef={dupScrollRef}
                      rowHeight={164}
                      overscan={10}
                      initialChunk={16}
                      getKey={(grp) => grp.key}
                      className="space-y-2.5 pb-1"
                      renderRow={(grp) => {
                        const groupCover = grp.occurrences[0]?.track.thumbnailUrl;
                        return (
                          <div
                            data-testid="duplicate-group-card"
                            className="rounded-[16px] bg-[var(--pm-bg-input)] p-3"
                          >
                            <div className="mb-2.5 flex items-center justify-between gap-2.5">
                              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                {groupCover ? (
                                  <img
                                    src={optimizeArtworkUrl(groupCover, 'thumb')}
                                    alt=""
                                    loading="lazy"
                                    decoding="async"
                                    className="h-10 w-10 shrink-0 rounded-[8px] bg-[var(--pm-bg-elevated)] object-cover"
                                  />
                                ) : (
                                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-[var(--pm-bg-elevated)]">
                                    <Music2 className="h-4 w-4 pm-text-tertiary" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="truncate text-[13px] font-bold pm-text-primary">
                                    {grp.title}
                                  </div>
                                  <div className="truncate text-[11.5px] pm-text-secondary">
                                    {grp.artist}
                                  </div>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const keepIdx = grp.occurrences[0]?.index;
                                    const groupIndices = new Set(grp.occurrences.map((o) => o.index));
                                    setDupRemoveIndices((prev) => [
                                      ...prev.filter((i) => !groupIndices.has(i)),
                                      ...grp.occurrences
                                        .filter((o) => o.index !== keepIdx)
                                        .map((o) => o.index),
                                    ]);
                                  }}
                                  className="rounded-full bg-[var(--pm-bg-hover)] px-2.5 py-1 text-[10.5px] font-semibold pm-text-primary transition hover:brightness-110"
                                >
                                  Dejar solo 1
                                </button>
                                <span className="tabular-nums rounded-full bg-amber-500/20 px-2.5 py-1 text-[10.5px] font-bold text-amber-500">
                                  ×{grp.count}
                                </span>
                              </div>
                            </div>
                            <div className="space-y-1">
                              {grp.occurrences.map((occ) => {
                                const markedForRemoval = dupRemoveIndices.includes(occ.index);
                                const toggleOcc = () => {
                                  setDupRemoveIndices((prev) =>
                                    prev.includes(occ.index)
                                      ? prev.filter((x) => x !== occ.index)
                                      : [...prev, occ.index]
                                  );
                                };
                                return (
                                  <div
                                    key={`${grp.key}-${occ.index}`}
                                    data-testid={`dup-occurrence-${occ.index}`}
                                    onClick={toggleOcc}
                                    role="button"
                                    tabIndex={0}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        toggleOcc();
                                      }
                                    }}
                                    className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-[10px] px-2.5 py-2 text-xs transition-colors ${
                                      markedForRemoval
                                        ? 'bg-rose-500/12 hover:bg-rose-500/18'
                                        : 'bg-[var(--pm-bg-surface)] hover:bg-[var(--pm-bg-hover)]'
                                    }`}
                                  >
                                    <div className="flex min-w-0 items-center gap-2.5">
                                      <button
                                        type="button"
                                        aria-label={`Escuchar copia #${occ.index + 1} de ${occ.track.title}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void playTrack(occ.track);
                                        }}
                                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--pm-bg-hover)] pm-text-primary transition hover:scale-105"
                                      >
                                        <Play className="h-2.5 w-2.5 translate-x-[0.5px] fill-current" />
                                      </button>
                                      <span className="tabular-nums w-8 shrink-0 text-[11px] font-bold pm-text-tertiary">
                                        #{occ.index + 1}
                                      </span>
                                      <span
                                        className={`truncate font-semibold ${
                                          markedForRemoval ? 'line-through opacity-65 pm-text-secondary' : 'pm-text-primary'
                                        }`}
                                      >
                                        {occ.track.title}
                                      </span>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-2">
                                      <span className="tabular-nums text-[11px] pm-text-tertiary">
                                        {formatDurationSec(occ.track.durationSec)}
                                      </span>
                                      <span
                                        className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                                          markedForRemoval
                                            ? 'bg-rose-500/20 text-rose-400'
                                            : 'bg-emerald-500/20 text-emerald-500'
                                        }`}
                                      >
                                        {markedForRemoval ? 'Eliminar' : 'Conservar'}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }}
                    />
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-2 pt-2 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={dupRemoveIndices.length === 0}
                      data-testid="dup-delete-selected-btn"
                      onClick={() => {
                        const toDelete = [...dupRemoveIndices];
                        setDuplicatesModalOpen(false);
                        void removePlaylistTrackIndices(localPl.id, toDelete);
                      }}
                      className="pm-accent-pill pm-pressable rounded-[12px] py-2.5 text-xs font-bold disabled:opacity-40"
                    >
                      Eliminar seleccionadas ({dupRemoveIndices.length})
                    </button>
                    <button
                      type="button"
                      data-testid="dup-delete-all-btn"
                      onClick={() => {
                        setDuplicatesModalOpen(false);
                        void removePlaylistDuplicates(localPl.id);
                      }}
                      className="pm-pressable rounded-[12px] bg-[var(--pm-bg-input)] py-2.5 text-xs font-bold pm-text-primary transition hover:bg-[var(--pm-bg-hover)]"
                    >
                      Quitar todas automáticamente
                    </button>
                  </div>
                </div>
              </div>,
              document.body
            )}

            <div
              onDragOver={(e) => {
                const src = getDraggedSource();
                if (src?.playlistId === localPl.id) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                setPlaylistDropActive(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setPlaylistDropActive(false);
                }
              }}
              onDrop={(e) => {
                setPlaylistDropActive(false);
                const src = getDraggedSource();
                if (src?.playlistId === localPl.id) return;
                const dropped = readTracksFromDropEvent(e);
                if (dropped.length > 0) {
                  e.preventDefault();
                  void addTracksToPlaylistBatch(localPl.id, dropped);
                }
              }}
              className={`space-y-0.5 rounded-[14px] transition-colors ${
                playlistDropActive
                  ? 'bg-white/[0.04] ring-1 ring-inset ring-white/25'
                  : ''
              }`}
            >
              {localPl.tracks.length === 0 ? (
                <div className="pm-surface-card pm-no-hover rounded-[14px] border-dashed p-8 text-center text-xs pm-text-secondary">
                  Esta playlist está vacía. Arrastra canciones aquí o usa el buscador de abajo para añadir temas.
                </div>
              ) : localViewRows.length === 0 ? (
                <div className="pm-surface-card pm-no-hover rounded-[14px] p-6 text-center text-xs pm-text-secondary">
                  Ninguna canción coincide con «{playlistFilterQuery}»
                </div>
              ) : (
                <div
                  ref={localPlaylistListRef}
                  data-testid="detail-tracklist-card"
                  className="pm-tracklist-card"
                >
                  <VirtualizedTrackList
                    listKey={`local-${localPl.id}`}
                    items={localViewRows}
                    getKey={({ track: t, originalIndex }) => `${t.id}-${originalIndex}`}
                    className="space-y-0.5"
                    renderRow={({ track: t, originalIndex }) => (
                      <TrackListRow
                        track={t}
                        index={originalIndex}
                        queueContext={localQueue}
                        playlistId={localPl.id}
                        isPointerDragging={
                          allowManualReorder &&
                          Boolean(plDragState?.draggedIndices.includes(originalIndex))
                        }
                        hasActivePointerDrag={Boolean(allowManualReorder && plDragState)}
                        pointerShiftY={
                          !allowManualReorder || !plDragState || !plDragState.insideList
                            ? 0
                            : (() => {
                                const { fromIdx, draggedIndices, totalCount, targetIdx, rowHeight } = plDragState;
                                if (draggedIndices.includes(originalIndex)) return 0;
                                if (targetIdx === fromIdx) return 0;
                                if (draggedIndices.length <= 1) {
                                  if (fromIdx < targetIdx && originalIndex > fromIdx && originalIndex <= targetIdx) {
                                    return -rowHeight;
                                  }
                                  if (fromIdx > targetIdx && originalIndex >= targetIdx && originalIndex < fromIdx) {
                                    return rowHeight;
                                  }
                                  return 0;
                                }
                                const { uniqueSorted, remainingIndices, insertAt } = computeBlockInsertionSlot(
                                  Math.max(totalCount, localPl.tracks.length),
                                  draggedIndices,
                                  targetIdx,
                                  fromIdx
                                );
                                const remPos = remainingIndices.indexOf(originalIndex);
                                if (remPos < 0) return 0;
                                const newSlot = remPos < insertAt ? remPos : remPos + uniqueSorted.length;
                                return (newSlot - originalIndex) * rowHeight;
                              })()
                        }
                        onRowPointerDragDown={
                          allowManualReorder ? stableLocalRowPointerDown : undefined
                        }
                        onDropReorder={
                          allowManualReorder ? stableLocalRowDropReorder : undefined
                        }
                      />
                    )}
                  />
                </div>
              )}
            </div>
          </>
        );
      })()}

      {/* Collapsible Inline Add Songs Section (auto-open on small playlists, clean toggle on full ones) */}
      {isAddFinderOpen && (
      <section
        data-surface="content"
        className="pm-surface-card pm-no-hover space-y-4 rounded-[16px] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-bold pm-text-primary">
              Añadir canciones a «{localPl.name}»
            </h2>
            <p className="text-xs pm-text-tertiary">
              Busca temas o pulsa el menú ••• en cualquier canción de la app
            </p>
          </div>
          {localPl.tracks.length >= 1 && (
            <button
              type="button"
              aria-label="Ocultar buscador de playlist"
              onClick={() => setAddFinderOverride(false)}
              className="pm-hover rounded-full p-1.5 pm-text-tertiary hover:text-[var(--pm-text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setIsSearchingAdd(true);
            const found = await searchTracksForPlaylist(addSearchQuery);
            setAddSearchResults(found);
            setIsSearchingAdd(false);
          }}
          className="pm-input flex items-center gap-2.5 rounded-full px-4 py-2"
        >
          <Search className="h-4 w-4 pm-text-secondary" />
          <input
            type="search"
            aria-label="Buscar canciones para añadir a esta playlist"
            placeholder="Buscar canciones o artistas para añadir..."
            value={addSearchQuery}
            onChange={async (e) => {
              const q = e.target.value;
              setAddSearchQuery(q);
              if (q.trim().length >= 2) {
                setIsSearchingAdd(true);
                const found = await searchTracksForPlaylist(q);
                setAddSearchResults(found);
                setIsSearchingAdd(false);
              } else {
                setAddSearchResults([]);
              }
            }}
            className="flex-1 bg-transparent text-xs pm-text-primary placeholder:pm-text-tertiary focus:outline-none"
          />
          {isSearchingAdd && (
            <Loader2 className="h-4 w-4 animate-spin pm-text-secondary" />
          )}
        </form>

        <div className="space-y-1">
          {suggestedAdds.slice(0, 6).map((t) => (
            <div
              key={`add-${t.id}`}
              className="pm-hover flex items-center justify-between gap-3 rounded-[10px] px-2.5 py-2"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <img
                  src={t.thumbnailUrl}
                  alt=""
                  className="h-10 w-10 shrink-0 rounded-[7px] object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-medium pm-text-primary">
                    {t.title}
                  </div>
                  <div className="truncate text-xs pm-text-tertiary">
                    <ArtistLinks
                      artists={t.artists}
                      disableOnMobile
                      linkClassName="hover:underline hover:text-[var(--pm-text-primary)]"
                    />
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void addTrackToPlaylist(localPl.id, t)}
                className="pm-btn-secondary inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Añadir</span>
              </button>
            </div>
          ))}
        </div>
      </section>
      )}

      {/* Infinite Adaptive Playlist Recommendations (shown only when >= 10 songs) */}
      {localPl.tracks.length >= 10 && (
      <section
        data-surface="content"
        data-testid="playlist-recommendations-section"
        className="pm-surface-card pm-no-hover space-y-4 rounded-[16px] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-bold pm-text-primary">
              Recomendadas para esta playlist
            </h2>
            <p className="text-xs pm-text-tertiary">
              Sugerencias afines a tu playlist · pulsa Recargar para ver nuevas
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleReloadPlaylistRecs()}
            className="pm-btn-secondary pm-pressable inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoadingRecs ? 'animate-spin' : ''}`} />
            <span>Recargar</span>
          </button>
        </div>

        <div className="space-y-1">
          {visibleRecs.map((t) => (
            <div
              key={`pl-rec-${t.id}`}
              className="pm-hover flex items-center justify-between gap-2.5 rounded-[10px] px-2.5 py-2"
            >
              <button
                type="button"
                onClick={() => void playTrack(t, [t, ...visibleRecs])}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <img
                  src={t.thumbnailUrl}
                  alt=""
                  className="h-10 w-10 shrink-0 rounded-[7px] object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-medium pm-text-primary hover:underline">
                    {t.title}
                  </div>
                  <div className="truncate text-xs pm-text-tertiary">
                    {t.artists.map((a) => a.name).join(', ')}
                  </div>
                </div>
              </button>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  aria-label={`No recomendar ${t.title}`}
                  title="No recomendar nunca aquí"
                  onClick={() => void handleDismissRecommendedTrack(t)}
                  className="pm-icon-btn inline-flex h-8 w-8 items-center justify-center hover:!text-rose-400"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleAddRecommendedTrack(t)}
                  className="pm-btn-secondary inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Añadir</span>
                </button>
              </div>
            </div>
          ))}
          {visibleRecs.length === 0 && !isLoadingRecs && (
            <div className="py-4 text-center text-xs pm-text-tertiary">
              No quedan sugerencias en este lote. Pulsa <strong>Recargar</strong> para descubrir más canciones.
            </div>
          )}
        </div>
      </section>
      )}

      {renderInviteCollaboratorsModal({
        targetId: localPl.id,
        playlistName: localPl.name,
        shareCode: linkedShared?.shareCode ?? localPl.shareCode,
        memberIds: linkedShared?.memberIds ?? [],
      })}
    </div>
  );
});
DetailViewPanel.displayName = 'DetailViewPanel';

const ARTIST_BANNER_PALETTES: readonly [string, string][] = [
  ['#4C1D95', '#1E1B4B'],
  ['#1E3A8A', '#0F172A'],
  ['#831843', '#271024'],
  ['#115E59', '#092226'],
  ['#7C2D12', '#1C110C'],
  ['#3730A3', '#121329'],
];

function isValidHomeArtistImageUrl(raw?: string | null): raw is string {
  const u = String(raw ?? '').trim();
  if (!u) return false;
  return !/\/images\/artist\/\/|\/artist\/d41d8cd98f00b204e9800998ecf8427e/i.test(u);
}

const HomeArtistBannerImg: React.FC<{
  artistName: string;
  candidates: Array<string | null | undefined>;
}> = React.memo(({ artistName, candidates }) => {
  const urls = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const raw of candidates) {
      if (!isValidHomeArtistImageUrl(raw)) continue;
      if (!seen.has(raw)) {
        seen.add(raw);
        out.push(raw);
      }
    }
    return out;
  }, [candidates]);

  const signature = urls.join('|');
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    setIdx(0);
  }, [signature]);

  const activeUrl = urls[idx] ?? null;
  if (!activeUrl) {
    let hash = 0;
    for (let i = 0; i < artistName.length; i++) {
      hash = (hash * 31 + artistName.charCodeAt(i)) | 0;
    }
    const [c1, c2] = ARTIST_BANNER_PALETTES[Math.abs(hash) % ARTIST_BANNER_PALETTES.length]!;
    return (
      <div
        aria-hidden="true"
        data-testid="home-artist-banner-fallback-bg"
        className="pointer-events-none absolute -inset-[1px] h-[calc(100%+2px)] w-[calc(100%+2px)]"
        style={{ background: `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)` }}
      />
    );
  }

  return (
    <img
      src={activeUrl}
      alt=""
      aria-hidden="true"
      referrerPolicy="no-referrer"
      decoding="async"
      loading="lazy"
      onError={() => setIdx((i) => i + 1)}
      className="pointer-events-none absolute -inset-[1px] h-[calc(100%+2px)] w-[calc(100%+2px)] object-cover object-[50%_20%]"
    />
  );
});
HomeArtistBannerImg.displayName = 'HomeArtistBannerImg';

export const HomeScreen: React.FC = React.memo(() => {
  const {
    currentTrack,
    isPlaying,
    homeFeedReady,
    homeShelves,
    playlists,
    sharedPlaylists,
    playlistAppearances,
    importProgress,
    importResult,
    importActiveName,
    likedTracks,
    playHistory,
    searchResults,
    exploreEmergingArtists,
    playlistPlayCounts,
    artistHeroMetaById,
    isOfflineNetwork,
    offlineEntries,
    offlineTrackMeta,
    offlineDownloads,
    favoriteArtists,
    playTrack,
    playCollection,
    togglePlayPause,
    setNowPlayingOpen,
    openAlbumDetail,
    prefetchAlbumDetail,
    openArtistDetail,
    prefetchArtistDetail,
    prefetchTrackStream,
    openLocalPlaylistDetail,
    openEditorialMixDetail,
    recordPlaylistPlay,
    openTrackMenu,
    refreshHomeRecommendations,
  } = usePMusicStore(
    useShallow((s) => ({
      currentTrack: s.currentTrack,
      isPlaying: s.isPlaying,
      homeFeedReady: s.homeFeedReady,
      homeShelves: s.homeShelves,
      playlists: s.playlists,
      sharedPlaylists: s.sharedPlaylists,
      playlistAppearances: s.playlistAppearances,
      importProgress: s.importProgress,
      importResult: s.importResult,
      importActiveName: s.importActiveName,
      likedTracks: s.likedTracks,
      playHistory: s.playHistory,
      searchResults: s.searchResults,
      exploreEmergingArtists: s.exploreEmergingArtists,
      playlistPlayCounts: s.playlistPlayCounts,
      artistHeroMetaById: s.artistHeroMetaById,
      isOfflineNetwork: s.isOfflineNetwork,
      offlineEntries: s.offlineEntries,
      offlineTrackMeta: s.offlineTrackMeta,
      offlineDownloads: s.offlineDownloads,
      favoriteArtists: s.favoriteArtists,
      playTrack: s.playTrack,
      playCollection: s.playCollection,
      togglePlayPause: s.togglePlayPause,
      setNowPlayingOpen: s.setNowPlayingOpen,
      openAlbumDetail: s.openAlbumDetail,
      prefetchAlbumDetail: s.prefetchAlbumDetail,
      openArtistDetail: s.openArtistDetail,
      prefetchArtistDetail: s.prefetchArtistDetail,
      prefetchTrackStream: s.prefetchTrackStream,
      openLocalPlaylistDetail: s.openLocalPlaylistDetail,
      openEditorialMixDetail: s.openEditorialMixDetail,
      recordPlaylistPlay: s.recordPlaylistPlay,
      openTrackMenu: s.openTrackMenu,
      refreshHomeRecommendations: s.refreshHomeRecommendations,
    }))
  );
  const [isRefreshingHome, setIsRefreshingHome] = useState(false);
  const [confirmClearHomeOffline, setConfirmClearHomeOffline] = useState(false);
  const homeRootRef = useRef<HTMLDivElement | null>(null);
  const [hasRoomForTwoCols, setHasRoomForTwoCols] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  useEffect(() => {
    const el = homeRootRef.current;
    if (!el || typeof window === 'undefined') return;
    const measure = () => {
      const w = el.clientWidth || window.innerWidth;
      setHasRoomForTwoCols(w >= 660);
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => measure());
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const listen = homeShelves.find((s) => s.kind === 'listen_again');
  const mixes = homeShelves.find((s) => s.kind === 'mixes_for_you');
  const because = homeShelves.find((s) => s.kind === 'because_you_listened');
  const releases = homeShelves.find((s) => s.kind === 'favorite_new_releases');

  const liveCoverByTrackId = useMemo(() => {
    const map = new Map<string, string>();
    const record = (tr?: Track | null) => {
      if (!tr?.id) return;
      const u = (tr.thumbnailHighUrl ?? tr.thumbnailUrl ?? '').trim();
      if (u && !map.has(tr.id)) map.set(tr.id, u);
    };
    for (const pl of playlists) {
      for (const tr of pl.tracks) record(tr);
    }
    for (const spl of sharedPlaylists) {
      for (const tr of spl.tracks) record(tr);
    }
    for (const l of likedTracks) record(l.track);
    for (const h of playHistory) record(h.track);
    return map;
  }, [playlists, sharedPlaylists, likedTracks, playHistory]);

  // "Lo más escuchado": combine most-played user playlists + most-played tracks from history
  type MostListenedEntry =
    | {
        kind: 'playlist';
        key: string;
        playlist: (typeof playlists)[number];
        thumb: string;
        score: number;
      }
    | {
        kind: 'track';
        key: string;
        track: Track;
        thumb: string;
        score: number;
      };

  const mostListenedData = useMemo(() => {
    const trackPlayStats = new Map<
      string,
      { track: Track; count: number; lastMs: number }
    >();
    const historyCountByTrackId = new Map<string, number>();

    for (const h of playHistory) {
      if (h.signalType === 'skip_early' || !h.track?.id) continue;
      const tid = h.track.id;
      const ms = Date.parse(h.playedAt || '') || 0;
      const prevCount = historyCountByTrackId.get(tid) ?? 0;
      historyCountByTrackId.set(tid, prevCount + 1);
      const cur = trackPlayStats.get(tid);
      if (cur) {
        cur.count += 1;
        if (ms > cur.lastMs) cur.lastMs = ms;
      } else {
        trackPlayStats.set(tid, { track: h.track, count: 1, lastMs: ms });
      }
    }

    const rankedPlaylists = playlists
      .filter((pl) => pl.tracks.length > 0)
      .map((pl) => {
        const normKey = pl.name.trim().toLowerCase().replace(/\s+/g, ' ');
        const stat = playlistPlayCounts[normKey];
        const explicitCount = stat?.count ?? 0;
        const recencyBonus = stat?.lastPlayedAt
          ? Math.max(0, 1.5 - (Date.now() - stat.lastPlayedAt) / (7 * 86400_000))
          : 0;
        let inferredPlays = 0;
        for (const t of pl.tracks) {
          inferredPlays += historyCountByTrackId.get(t.id) ?? 0;
        }
        const totalScore = explicitCount * 4 + inferredPlays * 0.45 + recencyBonus;
        const coverInfo = resolvePlaylistCoverInfo(pl, playlistAppearances[pl.id]);
        const thumb =
          coverInfo.url ||
          pl.tracks[0]?.thumbnailHighUrl ||
          pl.tracks[0]?.thumbnailUrl ||
          '';
        return {
          kind: 'playlist' as const,
          key: `ml-pl-${pl.id}`,
          playlist: pl,
          thumb,
          score: totalScore,
          qualified: explicitCount >= 1 || inferredPlays >= 2,
        };
      })
      .filter((item) => item.qualified)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    const rankedTracks = Array.from(trackPlayStats.values())
      .map((item) => {
        const recency =
          item.lastMs > 0
            ? Math.max(0, 1 - (Date.now() - item.lastMs) / (14 * 86400_000))
            : 0;
        return {
          track: item.track,
          score: item.count * 2 + recency,
        };
      })
      .sort((a, b) => b.score - a.score)
      .map((x) => x.track);

    const seenTrackIds = new Set<string>();
    const combinedTracks: Track[] = [];
    for (const t of [...rankedTracks, ...(listen?.tracks ?? [])]) {
      if (!t?.id || seenTrackIds.has(t.id)) continue;
      seenTrackIds.add(t.id);
      combinedTracks.push(t);
      if (combinedTracks.length >= 8) break;
    }

    const entries: MostListenedEntry[] = [
      ...rankedPlaylists.map(({ kind, key, playlist, thumb, score }) => ({
        kind,
        key,
        playlist,
        thumb,
        score,
      })),
      ...combinedTracks
        .slice(0, Math.max(4, 6 - rankedPlaylists.length))
        .map((t, idx) => ({
          kind: 'track' as const,
          key: `ml-tr-${t.id}`,
          track: t,
          thumb:
            liveCoverByTrackId.get(t.id) ??
            t.thumbnailHighUrl ??
            t.thumbnailUrl ??
            '',
          score: 100 - idx,
        })),
    ].slice(0, 6);

    return {
      entries,
      tracksQueue: combinedTracks,
    };
  }, [playlists, playlistPlayCounts, playlistAppearances, playHistory, listen?.tracks, liveCoverByTrackId]);

  // Pre-warm top visible tracks so mobile first-tap playback starts instantaneously
  const warmedTrackIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (isOfflineNetwork) return;
    const candidates = [
      ...mostListenedData.tracksQueue.slice(0, 2),
      ...(listen?.tracks ?? []).slice(0, 2),
    ].slice(0, 3);
    const timers: ReturnType<typeof setTimeout>[] = [];
    candidates.forEach((tr, idx) => {
      if (!tr?.id || warmedTrackIdsRef.current.has(tr.id)) return;
      warmedTrackIdsRef.current.add(tr.id);
      timers.push(
        setTimeout(() => {
          prefetchTrackStream(tr, true);
        }, idx * 180)
      );
    });
    return () => {
      for (const id of timers) clearTimeout(id);
    };
  }, [isOfflineNetwork, mostListenedData.tracksQueue, listen?.tracks, prefetchTrackStream]);

  // Build "Tus artistas favoritos" in O(N) using pre-indexed portrait lookup
  const artistCards = useMemo(() => {
    const portraitByArtist = new Map<string, string>();
    for (const a of searchResults.artists) {
      const k = a.name.trim().toLowerCase();
      if (k && a.thumbnailUrl && !portraitByArtist.has(k)) {
        portraitByArtist.set(k, a.thumbnailUrl);
      }
    }
    for (const a of exploreEmergingArtists) {
      const k = a.name.trim().toLowerCase();
      if (k && a.thumbnailUrl && !portraitByArtist.has(k)) {
        portraitByArtist.set(k, a.thumbnailUrl);
      }
    }

    const userRealTracks: Track[] = [
      ...playlists.flatMap((p) => p.tracks),
      ...sharedPlaylists.flatMap((s) => s.tracks),
      ...likedTracks.map((l) => l.track),
      ...playHistory.filter((h) => h.signalType !== 'skip_early').map((h) => h.track),
    ];

    for (const t of userRealTracks) {
      const k = t.artists[0]?.name.trim().toLowerCase();
      const thumb = t.thumbnailHighUrl ?? t.thumbnailUrl;
      if (k && thumb && !portraitByArtist.has(k)) {
        portraitByArtist.set(k, thumb);
      }
    }

    const libraryArtistCounts = new Map<
      string,
      { id?: string; name: string; count: number; img: string; isHearted: boolean }
    >();
    for (const fa of favoriteArtists) {
      const k = fa.artistName.trim().toLowerCase();
      if (!k) continue;
      libraryArtistCounts.set(k, {
        id: fa.artistId,
        name: fa.artistName,
        count: 1000,
        img: fa.thumbnailUrl || portraitByArtist.get(k) || '',
        isHearted: true,
      });
    }
    const seenTrackIdsForCounts = new Set<string>();
    for (const t of userRealTracks) {
      if (!t?.id || seenTrackIdsForCounts.has(t.id)) continue;
      seenTrackIdsForCounts.add(t.id);
      const primary = t.artists[0];
      if (!primary?.name) continue;
      const k = primary.name.trim().toLowerCase();
      const existing = libraryArtistCounts.get(k);
      if (existing) {
        existing.count += 1;
        if (!existing.img) existing.img = t.thumbnailHighUrl ?? t.thumbnailUrl ?? '';
        if (!existing.id && primary.id) existing.id = primary.id;
      } else {
        libraryArtistCounts.set(k, {
          id: primary.id,
          name: primary.name,
          count: 1,
          img: portraitByArtist.get(k) ?? '',
          isHearted: false,
        });
      }
    }
    return Array.from(libraryArtistCounts.values())
      .filter((entry) => entry.isHearted || entry.count >= 2)
      .sort((a, b) => Number(b.isHearted) - Number(a.isHearted) || b.count - a.count)
      .slice(0, 12)
      .map((entry) => ({
        a: { id: entry.id, name: entry.name },
        img: entry.img,
      }));
  }, [
    playlists,
    sharedPlaylists,
    likedTracks,
    playHistory,
    favoriteArtists,
    searchResults.artists,
    exploreEmergingArtists,
  ]);

  const artistHeroPrefetchRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (isOfflineNetwork) return;
    artistCards.slice(0, 12).forEach(({ a, img }) => {
      const idOrName = (a.id ?? a.name).trim();
      if (!idOrName) return;
      const nameKey = a.name.trim().toLowerCase();
      if (artistHeroMetaById[idOrName] || artistHeroMetaById[nameKey]) return;
      if (artistHeroPrefetchRef.current.has(idOrName)) return;
      artistHeroPrefetchRef.current.add(idOrName);
      prefetchArtistDetail(idOrName, { name: a.name, thumbnailUrl: img });
    });
  }, [artistCards, artistHeroMetaById, isOfflineNetwork, prefetchArtistDetail]);

  const mobileListenPages = useMemo(() => {
    const src = (listen?.tracks ?? []).slice(0, 12);
    const pages: Track[][] = [];
    for (let i = 0; i < src.length; i += 4) {
      pages.push(src.slice(i, i + 4));
    }
    return pages;
  }, [listen?.tracks]);

  const linerDailyMixCards = useMemo(() => {
    type LinerMixItem = {
      id: string;
      title: string;
      subtitle: string;
      coverUrl: string;
      coverUrls: string[];
      accentColor: string;
      variant: 'descubre' | 'mix' | 'discover';
      kicker: string;
      badgeText: string;
      labelLeft: string;
      labelRight: string;
      tracks: Track[];
    };

    const rawMixes = mixes?.mixes ?? [];
    if (rawMixes.length === 0) return [] as LinerMixItem[];

    const poolMap = new Map<string, Track>();
    const pushTrack = (t?: Track | null) => {
      if (t?.id && !poolMap.has(t.id)) poolMap.set(t.id, t);
    };
    for (const m of rawMixes) {
      for (const t of m.tracks ?? []) pushTrack(t);
    }
    for (const pl of playlists) {
      for (const t of pl.tracks) pushTrack(t);
    }
    for (const l of likedTracks) pushTrack(l.track);
    for (const h of playHistory) pushTrack(h.track);
    for (const t of because?.tracks ?? []) pushTrack(t);
    for (const t of listen?.tracks ?? []) pushTrack(t);
    const combinedPool = Array.from(poolMap.values());

    const usedCovers = new Set<string>();
    const pickDistinctCover = (tracks: readonly Track[], preferred?: string): string => {
      if (preferred && !usedCovers.has(preferred)) {
        usedCovers.add(preferred);
        return preferred;
      }
      for (const t of tracks) {
        const u = (t.thumbnailHighUrl ?? t.thumbnailUrl ?? '').trim();
        if (u && !usedCovers.has(u)) {
          usedCovers.add(u);
          return u;
        }
      }
      const fb =
        (preferred ?? '').trim() ||
        tracks[0]?.thumbnailHighUrl ||
        tracks[0]?.thumbnailUrl ||
        '';
      if (fb) usedCovers.add(fb);
      return fb;
    };

    const pickMixCardCovers = (tracks: readonly Track[], leadCover: string): string[] => {
      const seen = new Set<string>();
      const out: string[] = [];
      if (leadCover.trim()) {
        seen.add(leadCover.trim());
        out.push(leadCover.trim());
      }
      for (const t of tracks) {
        const u = (t.thumbnailHighUrl ?? t.thumbnailUrl ?? '').trim();
        if (!u || seen.has(u)) continue;
        seen.add(u);
        out.push(u);
        if (out.length >= 9) return out;
      }
      for (const t of combinedPool) {
        const u = (t.thumbnailHighUrl ?? t.thumbnailUrl ?? '').trim();
        if (!u || seen.has(u)) continue;
        seen.add(u);
        out.push(u);
        if (out.length >= 9) return out;
      }
      return out;
    };

    const fillToFifty = (primary: readonly Track[], excludeIds?: Set<string>): Track[] => {
      const result: Track[] = [];
      const seen = new Set<string>();
      for (const t of primary) {
        if (!t?.id || seen.has(t.id)) continue;
        seen.add(t.id);
        result.push(t);
        if (result.length >= 50) return result;
      }
      for (const t of combinedPool) {
        if (!t?.id || seen.has(t.id) || excludeIds?.has(t.id)) continue;
        seen.add(t.id);
        result.push(t);
        if (result.length >= 50) return result;
      }
      for (const t of combinedPool) {
        if (!t?.id || seen.has(t.id)) continue;
        seen.add(t.id);
        result.push(t);
        if (result.length >= 50) break;
      }
      return result;
    };

    const cards: LinerMixItem[] = [];
    const dailyMix = rawMixes.find((m) => m.id === 'mix_daily_mix');
    const descubreMix = rawMixes.find((m) => m.id === 'mix_descubre_lo_nuevo');
    const discoverMix = rawMixes.find((m) => m.id === 'mix_daily_discover');

    // 1. Descubre lo Nuevo FIRST
    if (descubreMix && descubreMix.tracks.length > 0) {
      const descCover = pickDistinctCover(descubreMix.tracks, descubreMix.coverUrl);
      cards.push({
        id: descubreMix.id,
        title: descubreMix.title,
        subtitle: formatMixArtistsSubtitle(descubreMix.tracks, descubreMix.subtitle),
        coverUrl: descCover,
        coverUrls: pickMixCardCovers(descubreMix.tracks, descCover),
        accentColor: LINER_MIX_PALETTES[0],
        variant: 'descubre',
        kicker: 'DESCUBRE',
        badgeText: '15 DÍAS',
        labelLeft: 'LO NUEVO',
        labelRight: '',
        tracks: descubreMix.tracks,
      });
    }

    // 2 & 3. Strictly 2 Daily Mixes of 50 songs each
    if (dailyMix) {
      const dm1Tracks = fillToFifty(dailyMix.tracks.slice(0, 50));
      if (dm1Tracks.length > 0) {
        const dm1Cover = pickDistinctCover(dm1Tracks, dailyMix.coverUrl);
        cards.push({
          id: dailyMix.id,
          title: 'Daily Mix 1',
          subtitle: formatMixArtistsSubtitle(dm1Tracks, dailyMix.subtitle),
          coverUrl: dm1Cover,
          coverUrls: pickMixCardCovers(dm1Tracks, dm1Cover),
          accentColor: LINER_MIX_PALETTES[1],
          variant: 'mix',
          kicker: 'DAILY',
          badgeText: String(dm1Tracks.length),
          labelLeft: 'MIX',
          labelRight: '01',
          tracks: dm1Tracks,
        });
      }

      const dm1LeadIds = new Set(dm1Tracks.slice(0, 25).map((t) => t.id));
      const tailTracks = dailyMix.tracks.slice(50, 100);
      const leadArtistKey = (dm1Tracks[0]?.artists?.[0]?.name ?? '').trim().toLowerCase();
      const altAnchorTracks = combinedPool.filter((t) => {
        const ak = (t.artists?.[0]?.name ?? '').trim().toLowerCase();
        return Boolean(ak && ak !== leadArtistKey && !dm1LeadIds.has(t.id));
      });
      const dm2Raw = [
        ...tailTracks,
        ...altAnchorTracks,
        ...dailyMix.tracks.slice(25).reverse(),
      ];
      const dm2Tracks = fillToFifty(dm2Raw, dm1LeadIds);
      if (dm2Tracks.length > 0) {
        const freshCoverTrack = dm2Tracks.find((t) => {
          const u = (t.thumbnailHighUrl ?? t.thumbnailUrl ?? '').trim();
          return Boolean(u && !usedCovers.has(u));
        });
        const orderedDm2 = freshCoverTrack
          ? [freshCoverTrack, ...dm2Tracks.filter((t) => t.id !== freshCoverTrack.id)]
          : dm2Tracks;
        const dm2Cover = pickDistinctCover(orderedDm2);
        cards.push({
          id: 'mix_daily_mix_2',
          title: 'Daily Mix 2',
          subtitle: formatMixArtistsSubtitle(orderedDm2, 'Tu segundo mix diario'),
          coverUrl: dm2Cover,
          coverUrls: pickMixCardCovers(orderedDm2, dm2Cover),
          accentColor: LINER_MIX_PALETTES[2],
          variant: 'mix',
          kicker: 'DAILY',
          badgeText: String(orderedDm2.length),
          labelLeft: 'MIX',
          labelRight: '02',
          tracks: orderedDm2,
        });
      }
    } else {
      rawMixes
        .filter((m) => m.id !== 'mix_descubre_lo_nuevo' && m.id !== 'mix_daily_discover')
        .slice(0, 2)
        .forEach((m, i) => {
          const mixNum = i + 1;
          const sliced = fillToFifty(m.tracks);
          if (sliced.length === 0) return;
          const mCover = pickDistinctCover(sliced, m.coverUrl);
          cards.push({
            id: m.id,
            title: `Daily Mix ${mixNum}`,
            subtitle: formatMixArtistsSubtitle(sliced, m.subtitle),
            coverUrl: mCover,
            coverUrls: pickMixCardCovers(sliced, mCover),
            accentColor: LINER_MIX_PALETTES[mixNum] ?? LINER_MIX_PALETTES[1],
            variant: 'mix',
            kicker: 'DAILY',
            badgeText: String(sliced.length),
            labelLeft: 'MIX',
            labelRight: String(mixNum).padStart(2, '0'),
            tracks: sliced,
          });
        });
    }

    // 4. Daily Discover LAST
    if (discoverMix && discoverMix.tracks.length > 0) {
      const discCover = pickDistinctCover(discoverMix.tracks, discoverMix.coverUrl);
      cards.push({
        id: discoverMix.id,
        title: discoverMix.title,
        subtitle: formatMixArtistsSubtitle(discoverMix.tracks, discoverMix.subtitle),
        coverUrl: discCover,
        coverUrls: pickMixCardCovers(discoverMix.tracks, discCover),
        accentColor: LINER_MIX_PALETTES[3],
        variant: 'discover',
        kicker: 'DAILY',
        badgeText: 'RADAR',
        labelLeft: 'DISCOVER',
        labelRight: '',
        tracks: discoverMix.tracks,
      });
    }

    return cards;
  }, [mixes?.mixes, playlists, likedTracks, playHistory, because?.tracks, listen?.tracks]);

  useEffect(() => {
    if (
      linerDailyMixCards.length === 0 ||
      (typeof import.meta !== 'undefined' && Boolean((import.meta as { vitest?: unknown }).vitest))
    ) {
      return;
    }
    const timer = setTimeout(() => {
      prewarmDailyMixBannersInBackground(
        linerDailyMixCards
          .map((mix) => ({
            playlistId: mix.id,
            coverUrls: canonicalizeBannerCoverUrls(
              mix.tracks.map((t) => t.thumbnailUrl || t.thumbnailHighUrl),
              mix.coverUrl
            ),
            accentHex: mix.accentColor,
          }))
          .filter((entry) => entry.coverUrls.length > 0)
      );
    }, 80);
    return () => clearTimeout(timer);
  }, [linerDailyMixCards]);

  const featuredAlbums = useMemo(
    () => filterFeaturedAlbums(releases?.albums),
    [releases?.albums]
  );

  return (
    <div ref={homeRootRef} className="relative isolate space-y-6 sm:space-y-8">
      <div
        aria-hidden="true"
        data-testid="home-thematic-backdrop"
        className="pm-home-thematic-backdrop pointer-events-none"
      >
        <div className="pm-home-thematic-aurora" />
      </div>
      {mostListenedData.entries.length === 0 && (
        <div className="flex justify-end">
          <button
            type="button"
            data-testid="reset-home-recommendations-btn"
            aria-label="Reiniciar escuchar de nuevo y recomendaciones"
            disabled={isRefreshingHome}
            onClick={async () => {
              setIsRefreshingHome(true);
              await refreshHomeRecommendations(true);
              setIsRefreshingHome(false);
            }}
            className="pm-icon-btn pm-pressable inline-flex h-9 shrink-0 items-center justify-center gap-1.5 px-1 text-xs font-semibold disabled:opacity-35"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingHome ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Reiniciar inicio</span>
          </button>
        </div>
      )}

      {isOfflineNetwork && (
        <div className="space-y-4">
          <div
            role="status"
            className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-[13px] font-medium pm-text-primary"
          >
            Sin conexión. Mostrando tu caché offline y catálogo guardado.
          </div>
          {(() => {
            const downloadedIds = new Set<string>([
              ...offlineEntries.map((e) => e.trackId),
              ...Object.keys(offlineDownloads).filter((id) => offlineDownloads[id] === 'downloaded'),
            ]);
            if (downloadedIds.size === 0) return null;
            const byId = new Map<string, Track>();
            for (const [id, tr] of Object.entries(offlineTrackMeta)) {
              if (downloadedIds.has(id) && tr?.id) byId.set(id, tr);
            }
            for (const pl of playlists) {
              for (const tr of pl.tracks) {
                if (downloadedIds.has(tr.id) && !byId.has(tr.id)) byId.set(tr.id, tr);
              }
            }
            for (const l of likedTracks) {
              if (downloadedIds.has(l.track.id) && !byId.has(l.track.id)) byId.set(l.track.id, l.track);
            }
            for (const h of playHistory) {
              if (downloadedIds.has(h.track.id) && !byId.has(h.track.id)) byId.set(h.track.id, h.track);
            }
            const offlineTracksList = Array.from(byId.values());
            if (offlineTracksList.length === 0) return null;
            return (
              <section
                data-testid="home-offline-downloads"
                className="pm-surface-card space-y-2.5 rounded-[16px] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold pm-text-primary">
                      En este dispositivo · Listas para reproducir ({offlineTracksList.length})
                    </h2>
                    <p className="text-xs pm-text-secondary">
                      Audio guardado en local disponible sin internet
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void playCollection(offlineTracksList)}
                      className="pm-btn-primary inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Reproducir descargadas
                    </button>
                    <button
                      type="button"
                      data-testid="home-clear-all-offline-btn"
                      onClick={() => {
                        if (!confirmClearHomeOffline) {
                          setConfirmClearHomeOffline(true);
                          setTimeout(() => setConfirmClearHomeOffline(false), 3500);
                          return;
                        }
                        setConfirmClearHomeOffline(false);
                        void usePMusicStore.getState().clearAllOfflineTracks();
                      }}
                      className={`pm-compact-btn pm-pressable inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors ${
                        confirmClearHomeOffline
                          ? 'bg-rose-500 text-white'
                          : 'border border-rose-500/35 bg-rose-500/12 text-rose-300 hover:bg-rose-500/20'
                      }`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{confirmClearHomeOffline ? '¿Confirmar borrar todas?' : 'Borrar todas'}</span>
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {offlineTracksList.slice(0, 12).map((tr, idx) => (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => void playTrack(tr, offlineTracksList)}
                      className="flex items-center gap-2.5 rounded-[10px] p-2 text-left transition-colors hover:bg-white/[0.08]"
                    >
                      <span className="w-5 shrink-0 text-center text-[11px] font-bold pm-text-tertiary">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-semibold pm-text-primary">
                          {tr.title}
                        </div>
                        <div className="truncate text-[11px] pm-text-secondary">
                          {tr.artists.map((a) => a.name).join(', ')}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            );
          })()}
        </div>
      )}

      {/* Quiet Home placeholder only when genuinely empty before initial hydration */}
      {!isOfflineNetwork &&
        !homeFeedReady &&
        !listen &&
        !mixes &&
        mostListenedData.entries.length === 0 &&
        favoriteArtists.length === 0 && (
        <div
          data-testid="home-loading-skeleton"
          aria-label="Cargando recomendaciones de inicio"
          className="space-y-6"
        >
          <div className="grid grid-cols-2 gap-2 sm:gap-2.5 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div
                key={`sk-tile-${i}`}
                className="pm-surface-card flex items-center gap-2.5 overflow-hidden rounded-[10px] pr-2.5 sm:gap-3 sm:rounded-[8px]"
              >
                <div className="h-[52px] w-[52px] shrink-0 bg-[var(--pm-bg-elevated)] sm:h-14 sm:w-14" />
                <div className="min-w-0 flex-1 space-y-1.5 py-1">
                  <div className="h-3.5 w-3/4 rounded bg-[var(--pm-bg-elevated)]" />
                  <div className="hidden h-2.5 w-1/2 rounded bg-[var(--pm-bg-elevated)] sm:block" />
                </div>
              </div>
            ))}
          </div>

          <section className="space-y-3">
            <div className="h-6 w-36 rounded-md bg-[var(--pm-bg-elevated)]" />
            <div className="flex gap-3.5 overflow-hidden">
              {[0, 1, 2, 3, 4].map((i) => (
                <div
                  key={`sk-card-${i}`}
                  className="pm-surface-card w-[144px] shrink-0 space-y-2 rounded-[14px] p-2.5 sm:w-[166px] sm:rounded-[12px] md:w-[178px]"
                >
                  <div className="aspect-square w-full rounded-[10px] bg-[var(--pm-bg-elevated)]" />
                  <div className="h-3.5 w-4/5 rounded bg-[var(--pm-bg-elevated)]" />
                  <div className="h-2.5 w-3/5 rounded bg-[var(--pm-bg-elevated)]" />
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-3">
            <div className="h-6 w-44 rounded-md bg-[var(--pm-bg-elevated)]" />
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-x-6">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={`sk-row-${i}`} className="flex items-center gap-3 rounded-[10px] py-1.5">
                  <div className="h-11 w-11 shrink-0 rounded-[8px] bg-[var(--pm-bg-elevated)]" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="h-3.5 w-2/3 rounded bg-[var(--pm-bg-elevated)]" />
                    <div className="h-2.5 w-1/3 rounded bg-[var(--pm-bg-elevated)]" />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Lo más escuchado: 2 columnas compactas cuando hay hueco, portadas grandes cuando es estrecho/móvil */}
      {mostListenedData.entries.length > 0 && (
        <section
          data-testid="home-most-listened-section"
          data-layout={hasRoomForTwoCols ? 'two-col' : 'large-covers'}
          className="space-y-3"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="pm-liner-heading text-[20px] sm:text-[23px] md:text-[25px]">
                Lo más <span className="pm-liner-heading-accent">escuchado</span>
              </h2>
              <p className="mt-0.5 text-[11.5px] pm-text-tertiary sm:text-[12.5px]">
                Tus playlists frecuentes y temas favoritos
              </p>
            </div>
            <button
              type="button"
              data-testid="reset-home-recommendations-btn"
              aria-label="Reiniciar escuchar de nuevo y recomendaciones"
              disabled={isRefreshingHome}
              onClick={async () => {
                setIsRefreshingHome(true);
                await refreshHomeRecommendations(true);
                setIsRefreshingHome(false);
              }}
              className="pm-icon-btn pm-pressable inline-flex h-9 shrink-0 items-center justify-center gap-1.5 px-1 text-xs font-semibold disabled:opacity-35"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingHome ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Reiniciar inicio</span>
            </button>
          </div>

          {hasRoomForTwoCols ? (
            <div className="grid grid-cols-2 gap-2.5">
              {mostListenedData.entries.map((entry) => {
                if (entry.kind === 'playlist') {
                  const pl = entry.playlist;
                  const plCollection: SelectableCollectionItem = {
                    key: `local_playlist:${pl.id}`,
                    kind: 'local_playlist',
                    id: pl.id,
                    title: pl.name,
                    thumbnailUrl: entry.thumb ?? undefined,
                    tracks: pl.tracks,
                  };
                  return (
                    <div
                      key={entry.key}
                      data-testid={`quick-playlist-tile-${pl.id}`}
                      data-collection-select-key={plCollection.key}
                      role="button"
                      tabIndex={0}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        usePMusicStore.getState().openCollectionMenu(plCollection, e.clientX, e.clientY);
                      }}
                      {...getMiddleClickQueueProps(
                        () => void usePMusicStore.getState().enqueueCollectionItem(plCollection),
                        { ignoreInteractiveChild: true }
                      )}
                      onPointerDown={(e) => {
                        const tileEl = e.currentTarget;
                        const el = e.target as HTMLElement | null;
                        if (el?.closest('button, a, [role="link"]')) return;
                        const st = usePMusicStore.getState();
                        beginCollectionFreePointerDrag({
                          pointerType: e.pointerType,
                          button: e.button,
                          clientX: e.clientX,
                          clientY: e.clientY,
                          collection: plCollection,
                          subtitle: `Playlist · ${pl.tracks.length} temas`,
                          thumbnailUrl: entry.thumb ?? undefined,
                          onDragActivated: () => {
                            tileEl.dataset.dragActivated = '1';
                          },
                          resolveTracks: st.resolveCollectionTracks,
                          onDropPlaylist: (plId, trs) => {
                            void st.addTracksToPlaylistBatch(plId, trs);
                          },
                          onDropLiked: (trs) => {
                            for (const tr of trs) void st.likeTrackIfNeeded(tr);
                          },
                          onDropQueue: (trs) => {
                            for (const tr of trs) st.addToQueue(tr);
                            st.showToast(`${trs.length} temas de «${pl.name}» añadidos a la cola`);
                          },
                        });
                      }}
                      onClickCapture={(e) => {
                        if (e.currentTarget.dataset.dragActivated === '1') {
                          e.preventDefault();
                          e.stopPropagation();
                          delete e.currentTarget.dataset.dragActivated;
                        }
                      }}
                      onClick={() => openLocalPlaylistDetail(pl.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openLocalPlaylistDetail(pl.id);
                        }
                      }}
                      className="pm-surface-card pm-pressable group flex cursor-pointer select-none items-center gap-3 overflow-hidden rounded-[12px] pr-3 transition-all hover:bg-white/[0.08]"
                    >
                      <div className="relative h-[60px] w-[60px] shrink-0 overflow-hidden bg-white/[0.04]">
                        {entry.thumb ? (
                          <img
                            src={optimizeArtworkUrl(entry.thumb, 'thumb')}
                            alt={pl.name}
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center pm-text-tertiary">
                            <ListMusic className="h-5 w-5" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 py-1.5">
                        <div className="truncate text-[13.5px] font-bold pm-text-primary">
                          {pl.name}
                        </div>
                        <div className="truncate text-[11.5px] pm-text-secondary">
                          Playlist · {pl.tracks.length} temas
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Reproducir playlist ${pl.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (pl.tracks.length > 0) {
                            recordPlaylistPlay(pl);
                            void playCollection(pl.tracks, { isPlaylist: true });
                          }
                        }}
                        className="pm-btn-primary pm-pressable flex h-8 w-8 shrink-0 items-center justify-center rounded-full opacity-0 shadow-md transition-opacity group-hover:opacity-100 focus:opacity-100"
                      >
                        <RoundedPlayIcon className="h-3.5 w-3.5 translate-x-[0.5px]" />
                      </button>
                    </div>
                  );
                }

                const t = entry.track;
                const active = currentTrack?.id === t.id;
                return (
                    <div
                      key={entry.key}
                      role="button"
                      tabIndex={0}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        usePMusicStore.getState().openTrackMenu(t, e.clientX, e.clientY);
                      }}
                      {...getMiddleClickQueueProps(
                        () => usePMusicStore.getState().addTracksToQueue([t]),
                        { ignoreInteractiveChild: true }
                      )}
                      onPointerDown={(e) => {
                        prefetchTrackStream(t, true);
                        const tileEl = e.currentTarget;
                        const el = e.target as HTMLElement | null;
                        if (el?.closest('button, a, [role="link"]')) return;
                        const st = usePMusicStore.getState();
                        beginTracksFreePointerDrag({
                          pointerType: e.pointerType,
                          button: e.button,
                          clientX: e.clientX,
                          clientY: e.clientY,
                          tracks: [t],
                          onDragActivated: () => {
                            tileEl.dataset.dragActivated = '1';
                          },
                          onDropPlaylist: (plId, trs) => {
                            void st.addTracksToPlaylistBatch(plId, trs);
                          },
                          onDropLiked: (trs) => {
                            for (const tr of trs) void st.likeTrackIfNeeded(tr);
                          },
                          onDropQueue: (trs) => {
                            for (const tr of trs) st.addToQueue(tr);
                            st.showToast(`«${t.title}» añadida a la cola`);
                          },
                        });
                      }}
                      onClickCapture={(e) => {
                        if (e.currentTarget.dataset.dragActivated === '1') {
                          e.preventDefault();
                          e.stopPropagation();
                          delete e.currentTarget.dataset.dragActivated;
                        }
                      }}
                      onClick={() => void playTrack(t, mostListenedData.tracksQueue)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          void playTrack(t, mostListenedData.tracksQueue);
                        }
                      }}
                      className={`pm-surface-card pm-pressable group flex cursor-pointer select-none items-center gap-3 overflow-hidden rounded-[12px] pr-3 transition-all hover:bg-white/[0.08] ${
                        active ? 'ring-1 ring-white/25' : ''
                      }`}
                    >
                    <div className="relative h-[60px] w-[60px] shrink-0 overflow-hidden bg-white/[0.04]">
                      <TrackArtwork
                        trackId={t.id}
                        src={entry.thumb}
                        title={t.title}
                        artistName={t.artists[0]?.name}
                        artistId={t.artists[0]?.id}
                        alt={t.title}
                        variant="list"
                        imgClassName="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1 py-1.5">
                      <div className="truncate text-[13.5px] font-bold pm-text-primary">
                        {t.title}
                      </div>
                      <div className="truncate text-[11.5px] pm-text-secondary">
                        {t.artists.map((a) => a.name).join(', ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={active && isPlaying ? `Pausar ${t.title}` : `Reproducir ${t.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (active) {
                          void togglePlayPause();
                        } else {
                          void playTrack(t, mostListenedData.tracksQueue);
                        }
                      }}
                      className={`pm-btn-primary pm-pressable flex h-8 w-8 shrink-0 items-center justify-center rounded-full shadow-md transition-opacity ${
                        active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                      }`}
                    >
                      {active && isPlaying ? (
                        <RoundedPauseIcon className="h-3.5 w-3.5" />
                      ) : (
                        <RoundedPlayIcon className="h-3.5 w-3.5 translate-x-[0.5px]" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="pm-no-scrollbar -mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-1">
              {mostListenedData.entries.map((entry) => {
                if (entry.kind === 'playlist') {
                  const pl = entry.playlist;
                  return (
                    <div
                      key={entry.key}
                      data-testid={`quick-playlist-tile-${pl.id}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => openLocalPlaylistDetail(pl.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openLocalPlaylistDetail(pl.id);
                        }
                      }}
                      className="pm-pressable group w-[156px] shrink-0 snap-start cursor-pointer space-y-2"
                    >
                      <div className="relative aspect-square w-full overflow-hidden rounded-[16px] bg-white/[0.04] shadow-lg">
                        {entry.thumb ? (
                          <img
                            src={optimizeArtworkUrl(entry.thumb, 'card')}
                            alt={pl.name}
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center pm-text-tertiary">
                            <ListMusic className="h-8 w-8" />
                          </div>
                        )}
                        <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
                          Playlist
                        </span>
                        <button
                          type="button"
                          aria-label={`Reproducir playlist ${pl.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (pl.tracks.length > 0) {
                              recordPlaylistPlay(pl);
                              void playCollection(pl.tracks, { isPlaylist: true });
                            }
                          }}
                          className="pm-btn-primary absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-full shadow-lg"
                        >
                          <RoundedPlayIcon className="h-4 w-4 translate-x-[0.5px]" />
                        </button>
                      </div>
                      <div className="min-w-0 px-0.5">
                        <div className="truncate text-[13px] font-bold pm-text-primary">
                          {pl.name}
                        </div>
                        <div className="truncate text-[11px] pm-text-secondary">
                          {pl.tracks.length} temas
                        </div>
                      </div>
                    </div>
                  );
                }

                const t = entry.track;
                const active = currentTrack?.id === t.id;
                return (
                  <div
                    key={entry.key}
                    role="button"
                    tabIndex={0}
                    onPointerDown={() => prefetchTrackStream(t, true)}
                    onClick={() => void playTrack(t, mostListenedData.tracksQueue)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        void playTrack(t, mostListenedData.tracksQueue);
                      }
                    }}
                    className="pm-pressable group w-[156px] shrink-0 snap-start cursor-pointer space-y-2"
                  >
                    <div className="relative aspect-square w-full overflow-hidden rounded-[16px] bg-white/[0.04] shadow-lg">
                      <TrackArtwork
                        trackId={t.id}
                        src={entry.thumb}
                        title={t.title}
                        artistName={t.artists[0]?.name}
                        artistId={t.artists[0]?.id}
                        alt={t.title}
                        variant="card"
                        imgClassName="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        aria-label={active && isPlaying ? `Pausar ${t.title}` : `Reproducir ${t.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (active) {
                            void togglePlayPause();
                          } else {
                            void playTrack(t, mostListenedData.tracksQueue);
                          }
                        }}
                        className="pm-btn-primary absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-full shadow-lg"
                      >
                        {active && isPlaying ? (
                          <RoundedPauseIcon className="h-4 w-4" />
                        ) : (
                          <RoundedPlayIcon className="h-4 w-4 translate-x-[0.5px]" />
                        )}
                      </button>
                    </div>
                    <div className="min-w-0 px-0.5">
                      <div className="truncate text-[13px] font-bold pm-text-primary">
                        {t.title}
                      </div>
                      <div className="truncate text-[11px] pm-text-secondary">
                        {t.artists.map((a) => a.name).join(', ')}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Mixes diarios (estilo Liner halftone dot-matrix con el logo de pMusic arriba) */}
      {linerDailyMixCards.length > 0 && (
        <CarouselSection
          title="Mixes diarios"
          titleLead="Mixes"
          titleAccent="diarios"
        >
          {linerDailyMixCards.map((mix) => (
            <LinerDailyMixCard
              key={mix.id}
              id={mix.id}
              title={mix.title}
              subtitle={mix.subtitle}
              coverUrl={mix.coverUrl}
              coverUrls={mix.coverUrls}
              accentColor={mix.accentColor}
              variant={mix.variant}
              labelLeft={mix.labelLeft}
              labelRight={mix.labelRight}
              selectableKey={`mix:${mix.id}`}
              selectableCollection={{
                key: `mix:${mix.id}`,
                kind: 'mix',
                id: mix.id,
                title: mix.title,
                artist: 'pMusic Mixes',
                thumbnailUrl: mix.coverUrl,
                tracks: mix.tracks,
              }}
              onOpen={() => {
                openEditorialMixDetail(
                  {
                    id: mix.id,
                    title: mix.title,
                    author: 'pMusic Mixes',
                    trackCount: mix.tracks.length,
                    thumbnailUrl: mix.coverUrl,
                    source: 'mix',
                  },
                  mix.tracks
                );
              }}
              onPlay={() => {
                if (mix.tracks.length > 0) {
                  void playCollection(mix.tracks, { isPlaylist: true });
                }
              }}
            />
          ))}
        </CarouselSection>
      )}

      {/* Álbumes destacados */}
      {featuredAlbums.length > 0 && (
        <CarouselSection
          title="Álbumes destacados"
          titleLead="Álbumes"
          titleAccent="destacados"
        >
          {featuredAlbums.map((al) => (
            <CoverCard
              key={al.id}
              frameless
              image={al.thumbnailUrl}
              title={al.title}
              selectableCollection={{
                key: `album:${al.id}`,
                kind: 'album',
                id: al.id,
                title: al.title,
                artist: al.artists?.[0]?.name,
                thumbnailUrl: al.thumbnailUrl,
              }}
              subtitleNode={
                <span>
                  {al.year ? `${al.year} · ` : ''}
                  <ArtistLinks
                    artists={al.artists}
                    linkClassName="hover:underline hover:text-[var(--pm-text-primary)]"
                  />
                </span>
              }
              onPrefetch={() =>
                prefetchAlbumDetail(al.id, {
                  title: al.title,
                  artist: al.artists?.[0]?.name,
                  thumbnailUrl: al.thumbnailUrl,
                })
              }
              onOpen={() =>
                void openAlbumDetail(al.id, {
                  title: al.title,
                  artist: al.artists?.[0]?.name,
                })
              }
            />
          ))}
        </CarouselSection>
      )}

      {/* Recomendado para ti */}
      {because?.tracks && because.tracks.length > 0 && (
        <CarouselSection
          title={because.title}
          titleLead="Recomendado"
          titleAccent="para ti"
          subtitle={because.subtitle}
        >
          {because.tracks.map((t) => (
            <CoverCard
              key={t.id}
              frameless
              image={t.thumbnailHighUrl ?? t.thumbnailUrl}
              title={t.title}
              subtitleNode={
                <ArtistLinks
                  artists={t.artists}
                  linkClassName="hover:underline hover:text-[var(--pm-text-primary)]"
                />
              }
              dragTrack={t}
              onOpen={() => void playTrack(t, because.tracks)}
              onPlay={() => void playTrack(t, because.tracks)}
            />
          ))}
        </CarouselSection>
      )}

      {/* Escuchar de nuevo: páginas horizontales deslizables en móvil + 2 columnas en desktop */}
      {listen?.tracks && listen.tracks.length > 0 && (
        <section className="space-y-3">
          <h2 className="pm-liner-heading text-[20px] sm:text-[23px] md:text-[25px]">
            Escuchar <span className="pm-liner-heading-accent">de nuevo</span>
          </h2>
          {/* Mobile interactive 4-row swipeable pages */}
          <div className="pm-no-scrollbar -mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-1 md:hidden">
            {mobileListenPages.map((pageTracks, pIdx) => (
              <div
                key={`ml-page-${pIdx}`}
                className="w-[86vw] max-w-[340px] shrink-0 snap-start space-y-1.5"
              >
                {pageTracks.map((t) => {
                  const active = currentTrack?.id === t.id;
                  return (
                    <div
                      key={`mob-listen-${t.id}`}
                      role="button"
                      tabIndex={0}
                      onPointerDown={() => prefetchTrackStream(t, true)}
                      onClick={() => void playTrack(t, listen.tracks)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          void playTrack(t, listen.tracks);
                        }
                      }}
                      className={`pm-pressable flex items-center gap-3 rounded-[12px] p-1.5 pr-1 transition-colors ${
                        active ? 'bg-white/[0.10]' : 'hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[8px] bg-white/[0.04]">
                        <TrackArtwork
                          trackId={t.id}
                          src={liveCoverByTrackId.get(t.id) ?? t.thumbnailHighUrl ?? t.thumbnailUrl}
                          title={t.title}
                          artistName={t.artists[0]?.name}
                          artistId={t.artists[0]?.id}
                          alt={t.title}
                          variant="list"
                          imgClassName="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13.5px] font-semibold pm-text-primary">
                          {t.title}
                        </div>
                        <div className="truncate text-[11.5px] pm-text-secondary">
                          {t.artists.map((a) => a.name).join(', ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Más opciones para ${t.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          const r = e.currentTarget.getBoundingClientRect();
                          openTrackMenu(t, r.left - 180, r.bottom + 6);
                        }}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full pm-text-tertiary hover:text-[var(--pm-text-primary)]"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          {/* Desktop 2-column TrackListRow grid */}
          <div className="hidden grid-cols-1 gap-x-6 md:grid md:grid-cols-2">
            {listen.tracks.slice(0, 8).map((t, i) => (
              <TrackListRow
                key={`listen-${t.id}`}
                track={t}
                index={i}
                queueContext={listen.tracks}
              />
            ))}
          </div>
        </section>
      )}

      {/* Artistas destacados: Banners temáticos de artista */}
      {artistCards.length > 0 && (
        <CarouselSection
          title="Tus artistas favoritos"
          titleLead="Tus artistas"
          titleAccent="favoritos"
        >
          {artistCards.map(({ a, img }) => {
            const heroMeta =
              (a.id ? artistHeroMetaById[a.id] : undefined) ??
              artistHeroMetaById[a.name.trim().toLowerCase()];
            const compactListeners = formatCompactArtistListeners(heroMeta?.subscribersText);
            const fallbackTopSong =
              heroMeta?.topSong ??
              playlists
                .flatMap((pl) => pl.tracks)
                .find((t) =>
                  t.artists.some(
                    (ar) => ar.name.trim().toLowerCase() === a.name.trim().toLowerCase()
                  )
                ) ??
              playHistory.find(
                (h) =>
                  h.signalType !== 'skip_early' &&
                  h.track.artists.some(
                    (ar) => ar.name.trim().toLowerCase() === a.name.trim().toLowerCase()
                  )
              )?.track;

            return (
              <div
                key={a.id ?? a.name}
                data-testid="home-artist-banner-card"
                role="button"
                tabIndex={0}
                onMouseEnter={() =>
                  prefetchArtistDetail(a.id ?? a.name, { name: a.name, thumbnailUrl: img })
                }
                onClick={() =>
                  void openArtistDetail(a.id ?? a.name, { name: a.name, thumbnailUrl: img })
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void openArtistDetail(a.id ?? a.name, { name: a.name, thumbnailUrl: img });
                  }
                }}
                className="pm-artist-banner-card pm-card-lift pm-pressable group relative flex h-[148px] w-[78vw] max-w-[292px] shrink-0 snap-start cursor-pointer flex-col justify-end overflow-hidden rounded-[20px] p-4 shadow-xl sm:h-[164px] sm:w-[292px]"
              >
                <HomeArtistBannerImg
                  artistName={a.name}
                  candidates={[
                    heroMeta?.bannerUrl ? optimizeArtworkUrl(heroMeta.bannerUrl, 'banner') : undefined,
                    heroMeta?.bannerUrl,
                    heroMeta?.avatarUrl ? optimizeArtworkUrl(heroMeta.avatarUrl, 'card') : undefined,
                    heroMeta?.avatarUrl,
                    img ? optimizeArtworkUrl(img, 'card') : undefined,
                    img,
                    fallbackTopSong?.thumbnailHighUrl || fallbackTopSong?.thumbnailUrl
                      ? optimizeArtworkUrl(fallbackTopSong.thumbnailHighUrl || fallbackTopSong.thumbnailUrl, 'card')
                      : undefined,
                    fallbackTopSong?.thumbnailHighUrl || fallbackTopSong?.thumbnailUrl,
                  ]}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-[1px] bg-gradient-to-t from-black/92 via-black/40 to-black/15"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-[1px] bg-gradient-to-r from-black/75 via-black/20 to-transparent"
                />
                <div className="relative z-10 mt-auto flex items-end justify-between gap-2.5 pt-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="line-clamp-2 break-words text-[18px] font-black leading-[1.06] tracking-tight text-white drop-shadow-[0_3px_14px_rgba(0,0,0,0.85)] sm:text-[20px]">
                      {a.name}
                    </h3>
                    {compactListeners ? (
                      <div className="mt-1 inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-white/85 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
                        <Headphones className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{compactListeners}</span>
                      </div>
                    ) : (
                      <div className="mt-1 text-[11px] font-medium text-white/75">
                        Artista
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </CarouselSection>
      )}
    </div>
  );
});
HomeScreen.displayName = 'HomeScreen';

const GENRE_CARDS = [
  { label: 'Latino', query: 'Género: Latino' },
  { label: 'Reggaetón', query: 'Género: Reggaetón' },
  { label: 'Rap & Hip-Hop', query: 'Género: Rap & Hip-Hop' },
  { label: 'Pop', query: 'Género: Pop' },
  { label: 'Electrónica', query: 'Género: Electrónica' },
  { label: 'R&B', query: 'Género: R&B' },
  { label: 'Dance', query: 'Género: Dance' },
  { label: 'Rock', query: 'Género: Rock' },
] as const;

export const ExploreScreen: React.FC = React.memo(() => {
  const {
    homeShelves,
    searchResults,
    playlists,
    likedTracks,
    exploreSimilarTracks,
    exploreEmergingArtists,
    isLoadingExplore,
    refreshExploreDiscovery,
    submitSearch,
    setActiveTab,
    playTrack,
    openAlbumDetail,
    prefetchAlbumDetail,
    openArtistDetail,
    prefetchArtistDetail,
  } = usePMusicStore(
    useShallow((s) => ({
      homeShelves: s.homeShelves,
      searchResults: s.searchResults,
      playlists: s.playlists,
      likedTracks: s.likedTracks,
      exploreSimilarTracks: s.exploreSimilarTracks,
      exploreEmergingArtists: s.exploreEmergingArtists,
      isLoadingExplore: s.isLoadingExplore,
      refreshExploreDiscovery: s.refreshExploreDiscovery,
      submitSearch: s.submitSearch,
      setActiveTab: s.setActiveTab,
      playTrack: s.playTrack,
      openAlbumDetail: s.openAlbumDetail,
      prefetchAlbumDetail: s.prefetchAlbumDetail,
      openArtistDetail: s.openArtistDetail,
      prefetchArtistDetail: s.prefetchArtistDetail,
    }))
  );

  const listen = useMemo(
    () => homeShelves.find((s) => s.kind === 'listen_again'),
    [homeShelves]
  );
  const releases = useMemo(
    () => homeShelves.find((s) => s.kind === 'favorite_new_releases'),
    [homeShelves]
  );
  const { similarDiscoverTracks, trendingSongs } = useMemo(() => {
    const ownedTracks = [
      ...playlists.flatMap((p) => p.tracks),
      ...likedTracks.map((l) => l.track),
    ];
    const ownedIds = new Set(ownedTracks.map((t) => t.id));
    const ownedKeys = new Set(
      ownedTracks.map(
        (t) => `${t.title.trim().toLowerCase()}::${(t.artists[0]?.name ?? '').trim().toLowerCase()}`
      )
    );
    const isNotOwned = (t: Track) => {
      if (ownedIds.has(t.id)) return false;
      const key = `${t.title.trim().toLowerCase()}::${(t.artists[0]?.name ?? '').trim().toLowerCase()}`;
      return !ownedKeys.has(key);
    };

    return {
      similarDiscoverTracks: (
        exploreSimilarTracks.length > 0
          ? exploreSimilarTracks
          : (listen?.tracks ?? [])
      )
        .filter(isNotOwned)
        .slice(0, 8),
      trendingSongs: (
        searchResults.songs.length > 0
          ? searchResults.songs
          : listen?.tracks ?? []
      )
        .filter(isNotOwned)
        .slice(0, 6),
    };
  }, [playlists, likedTracks, exploreSimilarTracks, listen?.tracks, searchResults.songs]);
  const albums =
    searchResults.albums.length > 0
      ? searchResults.albums
      : releases?.albums ?? [];
  const emergingArtists = exploreEmergingArtists;
  const artists = searchResults.artists;

  const heroDiscoveryTrack = similarDiscoverTracks[0] ?? trendingSongs[0] ?? null;

  return (
    <div className="pm-page-enter space-y-7 sm:space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-black tracking-tight pm-text-primary md:text-[32px]">
            Explorar
          </h1>
          <p className="text-[13px] pm-text-tertiary">
            Algoritmo de descubrimiento afín a tu estilo, letras y escena emergente
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refreshExploreDiscovery(true)}
          className="pm-icon-btn pm-pressable inline-flex items-center gap-1.5 px-1 py-1 text-xs font-semibold"
        >
          {isLoadingExplore ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          <span>Actualizar recomendaciones</span>
        </button>
      </div>

      {/* Featured Discovery Spotlight Hero (Minimalist pMusic OLED) */}
      {heroDiscoveryTrack && (
        <section
          data-surface="content"
          className="pm-surface-card relative overflow-hidden rounded-[20px] border border-white/[0.08] bg-white/[0.03] p-4 sm:p-6"
        >
          <div className="relative z-10 flex items-center gap-4 sm:gap-5">
            <TrackArtwork
              trackId={heroDiscoveryTrack.id}
              src={heroDiscoveryTrack.thumbnailHighUrl ?? heroDiscoveryTrack.thumbnailUrl}
              title={heroDiscoveryTrack.title}
              artistName={heroDiscoveryTrack.artists[0]?.name}
              artistId={heroDiscoveryTrack.artists[0]?.id}
              alt={heroDiscoveryTrack.title}
              variant="card"
              imgClassName="h-20 w-20 shrink-0 rounded-[14px] object-cover shadow-xl sm:h-24 sm:w-24 sm:rounded-[16px]"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="inline-flex items-center rounded-full border border-white/[0.08] bg-white/[0.06] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-white/75">
                <span>Selección pMusic · Para tu vibra</span>
              </div>
              <h2 className="truncate text-lg font-black tracking-tight pm-text-primary sm:text-2xl">
                {heroDiscoveryTrack.title}
              </h2>
              <p className="truncate text-xs font-medium pm-text-secondary sm:text-sm">
                {heroDiscoveryTrack.artists.map((a) => a.name).join(', ')}
              </p>
            </div>
            <button
              type="button"
              aria-label={`Reproducir ${heroDiscoveryTrack.title}`}
              onClick={() =>
                void playTrack(
                  heroDiscoveryTrack,
                  similarDiscoverTracks.length > 0 ? similarDiscoverTracks : trendingSongs
                )
              }
              className="pm-btn-primary pm-pressable inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-lg sm:h-12 sm:w-12"
            >
              <Play className="h-4 w-4 translate-x-[1px] fill-current sm:h-5 sm:w-5" />
            </button>
          </div>
        </section>
      )}

      {/* Genres Grid (Minimalist pMusic Monochrome) */}
      <section className="space-y-3">
        <h2 className="text-[19px] font-bold tracking-tight pm-text-primary sm:text-[20px]">
          Explorar géneros
        </h2>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          {GENRE_CARDS.map((g) => (
            <button
              key={g.query}
              type="button"
              onClick={() => {
                setActiveTab('Buscar');
                void submitSearch(g.query);
              }}
              className="pm-surface-card pm-card-lift group flex items-center justify-between gap-2.5 rounded-[14px] border border-white/[0.08] bg-white/[0.03] px-4 py-3.5 text-left transition-colors hover:border-white/[0.18] hover:bg-white/[0.07]"
            >
              <span className="truncate text-[13.5px] font-bold pm-text-primary">
                {g.label}
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-white/35 transition-all group-hover:translate-x-0.5 group-hover:text-white/85" />
            </button>
          ))}
        </div>
      </section>

      {/* Personalized Mega Discovery: Similar to Your Taste */}
      {similarDiscoverTracks.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-[20px] font-bold tracking-tight pm-text-primary">
              Para tu vibra · Similares a lo que escuchas
            </h2>
            <p className="text-[12.5px] pm-text-tertiary">
              Temas con sonido, temática y colaboradores afines a tus escuchas recientes
            </p>
          </div>
          <div className="grid grid-cols-1 gap-x-6 md:grid-cols-2">
            {similarDiscoverTracks.map((t, i) => (
              <TrackListRow
                key={`explore-sim-${t.id}`}
                track={t}
                index={i}
                queueContext={similarDiscoverTracks}
              />
            ))}
          </div>
        </section>
      )}

      {/* Emerging & Underground Scene Artists */}
      {emergingArtists.length > 0 && (
        <CarouselSection
          title="Artistas emergentes para descubrir"
          subtitle="Voces nuevas y colaboraciones de tu escena con potencial similar"
        >
          {emergingArtists.map((ar) => (
            <CoverCard
              key={`explore-emerging-${ar.id}`}
              image={ar.thumbnailUrl}
              title={ar.name}
              subtitle={
                ar.subscribersText
                  ? `Emergente · ${ar.subscribersText}`
                  : 'Escena afín'
              }
              round
              onPrefetch={() =>
                prefetchArtistDetail(ar.id || ar.name, {
                  name: ar.name,
                  thumbnailUrl: ar.thumbnailUrl,
                })
              }
              onOpen={() =>
                void openArtistDetail(ar.id || ar.name, {
                  name: ar.name,
                  thumbnailUrl: ar.thumbnailUrl,
                })
              }
            />
          ))}
        </CarouselSection>
      )}

      {/* Trending Songs */}
      {trendingSongs.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-[20px] font-bold tracking-tight pm-text-primary">
            Tendencias ahora
          </h2>
          <div className="grid grid-cols-1 gap-x-6 md:grid-cols-2">
            {trendingSongs.map((t, i) => (
              <TrackListRow
                key={`explore-trend-${t.id}`}
                track={t}
                index={i}
                queueContext={trendingSongs}
              />
            ))}
          </div>
        </section>
      )}

      {/* Featured Albums */}
      {albums.length > 0 && (
        <CarouselSection
          title="Álbumes destacados"
          subtitle="Lanzamientos populares en tu escena"
        >
          {albums.map((al) => (
            <CoverCard
              key={`explore-album-${al.id}`}
              image={al.thumbnailUrl}
              title={al.title}
              selectableCollection={{
                key: `album:${al.id}`,
                kind: 'album',
                id: al.id,
                title: al.title,
                artist: al.artists?.[0]?.name,
                thumbnailUrl: al.thumbnailUrl,
              }}
              subtitleNode={
                <span>
                  {al.year ? `${al.year} · ` : ''}
                  <ArtistLinks
                    artists={al.artists}
                    linkClassName="hover:underline hover:text-[var(--pm-text-primary)]"
                  />
                </span>
              }
              onPrefetch={() =>
                prefetchAlbumDetail(al.id, {
                  title: al.title,
                  artist: al.artists?.[0]?.name,
                  thumbnailUrl: al.thumbnailUrl,
                })
              }
              onOpen={() =>
                void openAlbumDetail(al.id, {
                  title: al.title,
                  artist: al.artists?.[0]?.name,
                })
              }
            />
          ))}
        </CarouselSection>
      )}

      {/* Artists to Discover */}
      {artists.length > 0 && (
        <CarouselSection
          title="Artistas para descubrir"
          subtitle="Perfiles esenciales de la escena actual"
        >
          {artists.map((ar) => (
            <CoverCard
              key={`explore-artist-${ar.id}`}
              image={ar.thumbnailUrl}
              title={ar.name}
              subtitle={ar.subscribersText ?? 'Artista'}
              round
              onPrefetch={() =>
                prefetchArtistDetail(ar.id, {
                  name: ar.name,
                  thumbnailUrl: ar.thumbnailUrl,
                })
              }
              onOpen={() =>
                void openArtistDetail(ar.id, {
                  name: ar.name,
                  thumbnailUrl: ar.thumbnailUrl,
                })
              }
              onPlay={() => {
                const match =
                  trendingSongs.find((t) =>
                    t.artists.some((a) => a.name === ar.name)
                  ) ?? trendingSongs[0];
                if (match) void playTrack(match, trendingSongs);
              }}
            />
          ))}
        </CarouselSection>
      )}
    </div>
  );
});
ExploreScreen.displayName = 'ExploreScreen';

const SearchInputBar: React.FC = React.memo(() => {
  const { spotlightOpen, setSpotlightOpen, searchQuery, isSearching, setSearchQuery, submitSearch } =
    usePMusicStore(
      useShallow((s) => ({
        spotlightOpen: s.spotlightOpen,
        setSpotlightOpen: s.setSpotlightOpen,
        searchQuery: s.searchQuery,
        isSearching: s.isSearching,
        setSearchQuery: s.setSearchQuery,
        submitSearch: s.submitSearch,
      }))
    );

  const [inputValue, setInputValue] = useState(searchQuery);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rotatingSearchPlaceholder = useRotatingSearchPlaceholder({
    paused: Boolean(inputValue.trim()),
  });

  useEffect(() => {
    if (!typingTimerRef.current) {
      setInputValue(searchQuery);
    }
  }, [searchQuery]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, []);

  const handleInputChange = (nextVal: string) => {
    setInputValue(nextVal);
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (!nextVal.trim()) {
      startTransition(() => {
        void setSearchQuery(nextVal, true);
      });
      return;
    }
    typingTimerRef.current = setTimeout(() => {
      typingTimerRef.current = null;
      startTransition(() => {
        void setSearchQuery(nextVal);
      });
    }, 55);
  };

  if (spotlightOpen) {
    return (
      <button
        type="button"
        onClick={() => setSpotlightOpen(true)}
        className="pm-glass-search flex h-11 w-full items-center gap-3 rounded-full px-4 text-left text-[14px] pm-text-tertiary"
      >
        <Search className="h-4 w-4 shrink-0 pm-text-secondary" />
        <span className="truncate">{inputValue || rotatingSearchPlaceholder}</span>
      </button>
    );
  }

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (typingTimerRef.current) {
          clearTimeout(typingTimerRef.current);
          typingTimerRef.current = null;
        }
        void submitSearch(inputValue);
      }}
      className="pm-glass-search flex h-11 items-center gap-2.5 rounded-full px-4 transition-colors"
    >
      <Search className="h-4 w-4 shrink-0 pm-text-secondary" />
      <input
        type="search"
        role="searchbox"
        aria-label="Buscar canciones, artistas o álbumes"
        placeholder={rotatingSearchPlaceholder}
        value={inputValue}
        onChange={(e) => handleInputChange(e.target.value)}
        className="pm-text-btn pm-input-frameless min-w-0 flex-1 bg-transparent py-1 text-[14px] font-medium pm-text-primary placeholder:pm-text-tertiary focus:outline-none"
      />
      {isSearching && (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin pm-text-secondary" />
      )}
      {inputValue && (
        <button
          type="button"
          aria-label="Limpiar búsqueda"
          onClick={() => {
            if (typingTimerRef.current) {
              clearTimeout(typingTimerRef.current);
              typingTimerRef.current = null;
            }
            setInputValue('');
            void setSearchQuery('', true);
          }}
          className="pm-compact-btn pm-pressable flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </form>
  );
});
SearchInputBar.displayName = 'SearchInputBar';

export const SearchScreen: React.FC = React.memo(() => {
  const {
    spotlightOpen,
    setSpotlightOpen,
    searchQuery,
    isSearching,
    searchScope,
    searchResults,
    bestResult,
    artistHeroMetaById,
    recentSearches,
    recentSearchItems,
    likedTracks,
    playHistory,
    playlists,
    favoriteArtists,
    homeShelves,
    affinityProfile,
    exploreSimilarTracks,
    exploreEmergingArtists,
    isLoadingExplore,
    refreshExploreDiscovery,
    submitSearch,
    setSearchScope,
    clearRecentSearches,
    addRecentSearchTrack,
    addRecentSearchArtist,
    removeRecentSearchItem,
    clearRecentSearchItems,
    playTrack,
    prefetchTrackStream,
    openArtistDetail,
    prefetchArtistDetail,
    openAlbumDetail,
    prefetchAlbumDetail,
    openPlaylistDetail,
    prefetchPlaylistDetail,
  } = usePMusicStore(
    useShallow((s) => ({
      spotlightOpen: s.spotlightOpen,
      setSpotlightOpen: s.setSpotlightOpen,
      searchQuery: s.searchQuery,
      isSearching: s.isSearching,
      searchScope: s.searchScope,
      searchResults: s.searchResults,
      bestResult: s.bestResult,
      artistHeroMetaById: s.artistHeroMetaById,
      recentSearches: s.recentSearches,
      recentSearchItems: s.recentSearchItems,
      likedTracks: s.likedTracks,
      playHistory: s.playHistory,
      playlists: s.playlists,
      favoriteArtists: s.favoriteArtists,
      homeShelves: s.homeShelves,
      affinityProfile: s.affinityProfile,
      exploreSimilarTracks: s.exploreSimilarTracks,
      exploreEmergingArtists: s.exploreEmergingArtists,
      isLoadingExplore: s.isLoadingExplore,
      refreshExploreDiscovery: s.refreshExploreDiscovery,
      submitSearch: s.submitSearch,
      setSearchScope: s.setSearchScope,
      clearRecentSearches: s.clearRecentSearches,
      addRecentSearchTrack: s.addRecentSearchTrack,
      addRecentSearchArtist: s.addRecentSearchArtist,
      removeRecentSearchItem: s.removeRecentSearchItem,
      clearRecentSearchItems: s.clearRecentSearchItems,
      playTrack: s.playTrack,
      prefetchTrackStream: s.prefetchTrackStream,
      openArtistDetail: s.openArtistDetail,
      prefetchArtistDetail: s.prefetchArtistDetail,
      openAlbumDetail: s.openAlbumDetail,
      prefetchAlbumDetail: s.prefetchAlbumDetail,
      openPlaylistDetail: s.openPlaylistDetail,
      prefetchPlaylistDetail: s.prefetchPlaylistDetail,
    }))
  );

  const hasSearchText = Boolean(searchQuery.trim());

  const bestArtistKey =
    bestResult?.kind === 'artist' ? bestResult.item.id : null;
  const bestArtistName =
    bestResult?.kind === 'artist' ? bestResult.item.name : undefined;
  const bestArtistThumb =
    bestResult?.kind === 'artist' ? bestResult.item.thumbnailUrl : undefined;

  useEffect(() => {
    if (!hasSearchText || !bestArtistKey) return;
    prefetchArtistDetail(bestArtistKey, {
      name: bestArtistName,
      thumbnailUrl: bestArtistThumb,
    });
  }, [hasSearchText, bestArtistKey, bestArtistName, bestArtistThumb, prefetchArtistDetail]);

  const bestArtistHeroMeta =
    bestResult?.kind === 'artist'
      ? artistHeroMetaById[bestResult.item.id] ??
        artistHeroMetaById[bestResult.item.name.trim().toLowerCase()]
      : undefined;
  const bestArtistRawListeners =
    bestResult?.kind === 'artist'
      ? bestArtistHeroMeta?.subscribersText ?? bestResult.item.subscribersText
      : undefined;
  const bestArtistCompactListeners = formatCompactArtistListeners(bestArtistRawListeners);

  const { mergedRecommendedTracks, mergedRecommendedArtists } = useMemo(() => {
    if (hasSearchText) {
      return { mergedRecommendedTracks: [] as Track[], mergedRecommendedArtists: [] as ArtistSummary[] };
    }
    const { recommendedTracks, recommendedArtists } = buildSearchHomeRecommendations({
      likedTracks,
      playHistory,
      playlists,
      recentSearchItems,
      recentSearches,
      favoriteArtists,
      homeShelves,
      affinityProfile,
    });

    const tracksOut: Track[] = [];
    const seenRecTrackIds = new Set<string>();
    for (const tr of [...recommendedTracks, ...exploreSimilarTracks]) {
      if (!tr?.id || seenRecTrackIds.has(tr.id)) continue;
      seenRecTrackIds.add(tr.id);
      tracksOut.push(tr);
    }

    const artistsOut = [...recommendedArtists];
    const seenRecArtistKeys = new Set(
      recommendedArtists.map((a) => `${a.id}::${a.name.trim().toLowerCase()}`)
    );
    for (const ar of exploreEmergingArtists) {
      const key = `${ar.id}::${ar.name.trim().toLowerCase()}`;
      if (!ar?.name || seenRecArtistKeys.has(key)) continue;
      seenRecArtistKeys.add(key);
      artistsOut.push(ar);
    }
    return {
      mergedRecommendedTracks: tracksOut,
      mergedRecommendedArtists: artistsOut,
    };
  }, [
    hasSearchText,
    likedTracks,
    playHistory,
    playlists,
    recentSearchItems,
    recentSearches,
    favoriteArtists,
    homeShelves,
    affinityProfile,
    exploreSimilarTracks,
    exploreEmergingArtists,
  ]);

  const discoverySpotlightTrack = exploreSimilarTracks[0] ?? mergedRecommendedTracks[0] ?? null;

  const scopes: readonly SearchScopeTab[] = [
    'Todo',
    'Canciones',
    'Artistas',
    'Álbumes',
    'Playlists',
  ];

  const scopeCount = (scope: SearchScopeTab): number => {
    if (!hasSearchText) return 0;
    if (scope === 'Canciones') return searchResults.songs.length;
    if (scope === 'Artistas') return searchResults.artists.length;
    if (scope === 'Álbumes') return searchResults.albums.length;
    if (scope === 'Playlists') return searchResults.playlists.length;
    return (
      searchResults.songs.length +
      searchResults.artists.length +
      searchResults.albums.length +
      searchResults.playlists.length
    );
  };

  return (
    <div className="pm-page-enter relative isolate space-y-5 sm:space-y-6">
      <div
        aria-hidden="true"
        data-testid="search-thematic-backdrop"
        className="pm-home-thematic-backdrop pointer-events-none"
      >
        <div className="pm-home-thematic-aurora" />
      </div>

      <div className="flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h1 className="pm-liner-heading text-[26px] sm:text-[30px]">
            Explora y <span className="pm-liner-heading-accent">busca</span>
          </h1>
          <p className="hidden text-[13px] pm-text-tertiary sm:block">
            Canciones, artistas, álbumes y descubrimiento para tu vibra
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {!hasSearchText && (
            <button
              type="button"
              aria-label="Actualizar recomendaciones"
              onClick={() => void refreshExploreDiscovery(true)}
              className="pm-icon-btn pm-compact-btn pm-pressable flex h-9 w-9 items-center justify-center"
            >
              <RefreshCw
                className={`h-4 w-4 ${isLoadingExplore ? 'animate-spin' : ''}`}
              />
            </button>
          )}
          <button
            type="button"
            onClick={() => setSpotlightOpen(true)}
            className="pm-btn-secondary pm-compact-btn pm-pressable hidden h-9 items-center gap-2 px-1 text-xs font-medium md:inline-flex"
          >
            <Search className="h-3.5 w-3.5" />
            <span>Búsqueda rápida</span>
            <kbd className="pm-elevated rounded border pm-border px-1.5 py-0.5 text-[11px] font-semibold pm-text-primary">
              Ctrl K
            </kbd>
          </button>
        </div>
      </div>

      {/* Authentic pMusic Liquid Glass Search Pill (isolated so typing never stutters) */}
      <SearchInputBar />

      {/* Recent Query Chips when idle (quick autocomplete pills removed) */}
      {!hasSearchText && recentSearches.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="shrink-0 text-[11px] font-semibold pm-text-tertiary">
            Recientes:
          </span>
          {recentSearches.slice(0, 4).map((rec) => (
            <button
              key={rec}
              type="button"
              onClick={() => void submitSearch(rec)}
              className="pm-compact-btn pm-pressable inline-flex h-8 shrink-0 items-center bg-transparent px-1.5 text-xs font-medium pm-text-secondary transition-colors hover:text-[var(--pm-text-primary)]"
            >
              {rec}
            </button>
          ))}
          <button
            type="button"
            onClick={() => clearRecentSearches()}
            className="pm-compact-btn shrink-0 px-1.5 text-xs font-medium pm-text-tertiary hover:text-[var(--pm-text-primary)] hover:underline"
          >
            Borrar
          </button>
        </div>
      )}

      {/* Personal Recent Searches + Monochrome pMusic OLED Discovery Hub when query is empty */}
      {!hasSearchText && !spotlightOpen && (
        <div className="space-y-6">
          {(recentSearchItems.length > 0 || recentSearches.length > 0) && (
            <section data-testid="search-recent-items" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[18px] font-bold tracking-tight pm-text-primary">
                  Tus búsquedas recientes
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    clearRecentSearchItems();
                    clearRecentSearches();
                  }}
                  className="pm-compact-btn text-xs font-medium pm-text-secondary hover:text-[var(--pm-text-primary)] hover:underline"
                >
                  Borrar todo
                </button>
              </div>
              {recentSearchItems.length > 0 && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {recentSearchItems.slice(0, 6).map((item) =>
                    item.kind === 'artist' ? (
                      <div
                        key={`search-rec-${item.id}`}
                        className="pm-surface-card pm-hover flex items-center gap-2.5 rounded-[12px] p-2.5"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            addRecentSearchArtist({
                              id: item.artistId,
                              name: item.name,
                              thumbnailUrl: item.thumbnailUrl,
                            });
                            void openArtistDetail(item.artistId, {
                              name: item.name,
                              thumbnailUrl: item.thumbnailUrl,
                            });
                          }}
                          className="pm-text-btn flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <img
                            src={optimizeArtworkUrl(item.thumbnailUrl, 'avatar')}
                            alt={item.name}
                            loading="lazy"
                            decoding="async"
                            className="h-10 w-10 shrink-0 rounded-full object-cover object-[50%_20%]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13.5px] font-semibold pm-text-primary">
                              {item.name}
                            </div>
                            <div className="truncate text-[11px] pm-text-tertiary">Artista</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          aria-label={`Quitar ${item.name} de recientes`}
                          onClick={() => removeRecentSearchItem(item.id)}
                          className="pm-compact-btn pm-text-tertiary hover:pm-text-primary flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div
                        key={`search-rec-${item.id}`}
                        className="pm-surface-card pm-hover group flex items-center gap-2.5 rounded-[12px] p-2.5"
                      >
                        <button
                          type="button"
                          aria-label={`Reproducir ${item.track.title}`}
                          onClick={() => {
                            addRecentSearchTrack(item.track);
                            void playTrack(item.track, [item.track]);
                          }}
                          className="pm-compact-btn relative h-10 w-10 shrink-0 overflow-hidden rounded-[8px]"
                        >
                          <TrackArtwork
                            trackId={item.track.id}
                            src={item.track.thumbnailHighUrl ?? item.track.thumbnailUrl}
                            title={item.track.title}
                            artistName={item.track.artists[0]?.name}
                            artistId={item.track.artists[0]?.id}
                            alt={item.track.title}
                            variant="list"
                            imgClassName="h-full w-full object-cover"
                          />
                          <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                            <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current text-white" />
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            addRecentSearchTrack(item.track);
                            void playTrack(item.track, [item.track]);
                          }}
                          className="pm-text-btn min-w-0 flex-1 text-left"
                        >
                          <div className="truncate text-[13.5px] font-semibold pm-text-primary hover:underline">
                            {item.track.title}
                          </div>
                          <div className="truncate text-[11px] pm-text-tertiary">
                            {item.track.artists.map((a) => a.name).join(', ')}
                          </div>
                        </button>
                        <button
                          type="button"
                          aria-label={`Quitar ${item.track.title} de recientes`}
                          onClick={() => removeRecentSearchItem(item.id)}
                          className="pm-compact-btn pm-text-tertiary hover:pm-text-primary flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )
                  )}
                </div>
              )}
            </section>
          )}

          {/* Subtle Obsidian pMusic Spotlight */}
          {discoverySpotlightTrack && (
            <section
              data-surface="content"
              data-testid="search-vibe-spotlight"
              className="pm-theme-cream-surface flex items-center gap-3.5 rounded-[16px] bg-[#141414] p-3.5"
            >
              <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-[10px] shadow-md sm:h-16 sm:w-16">
                <TrackArtwork
                  trackId={discoverySpotlightTrack.id}
                  src={
                    discoverySpotlightTrack.thumbnailHighUrl ??
                    discoverySpotlightTrack.thumbnailUrl
                  }
                  title={discoverySpotlightTrack.title}
                  artistName={discoverySpotlightTrack.artists[0]?.name}
                  artistId={discoverySpotlightTrack.artists[0]?.id}
                  alt={discoverySpotlightTrack.title}
                  variant="card"
                  imgClassName="h-full w-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <span className="block text-[10px] font-bold uppercase tracking-[0.14em] pm-text-tertiary">
                  Para tu vibra
                </span>
                <h2 className="truncate text-[16px] font-extrabold tracking-tight pm-text-primary sm:text-[18px]">
                  {discoverySpotlightTrack.title}
                </h2>
                <p className="truncate text-xs pm-text-secondary">
                  {discoverySpotlightTrack.artists.map((a) => a.name).join(', ')}
                </p>
              </div>
              <button
                type="button"
                aria-label={`Reproducir ${discoverySpotlightTrack.title}`}
                onClick={() =>
                  void playTrack(discoverySpotlightTrack, mergedRecommendedTracks)
                }
                className="pm-btn-primary pm-compact-btn pm-pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-lg"
              >
                <Play className="h-4.5 w-4.5 translate-x-[1px] fill-current" />
              </button>
            </section>
          )}

          {/* Minimalist pMusic Obsidian Genre Pills */}
          <section data-testid="search-genre-grid" className="space-y-3">
            <h2 className="text-[18px] font-bold tracking-tight pm-text-primary">
              Explora por estilo
            </h2>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
              {GENRE_CARDS.map((g) => (
                <button
                  key={g.query}
                  type="button"
                  onClick={() => void submitSearch(g.query)}
                  className="pm-hover pm-pressable group flex h-[52px] items-center justify-between gap-2.5 rounded-[14px] border border-white/[0.08] bg-white/[0.03] px-4 text-left transition-colors hover:border-white/[0.18] hover:bg-white/[0.07]"
                >
                  <span className="truncate text-[13.5px] font-bold pm-text-primary">
                    {g.label}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-white/35 transition-all group-hover:translate-x-0.5 group-hover:text-white/85" />
                </button>
              ))}
            </div>
          </section>

          {mergedRecommendedArtists.length > 0 && (
            <div data-testid="search-recommended-artists">
              <CarouselSection title="Artistas para descubrir">
                {mergedRecommendedArtists.slice(0, 12).map((artist) => (
                  <CoverCard
                    key={`rec-artist-${artist.id}-${artist.name}`}
                    image={artist.thumbnailUrl}
                    title={artist.name}
                    subtitle={artist.subscribersText ?? 'Para ti'}
                    round
                    onOpen={() => {
                      addRecentSearchArtist({
                        id: artist.id,
                        name: artist.name,
                        thumbnailUrl: artist.thumbnailUrl,
                      });
                      void openArtistDetail(artist.id, {
                        name: artist.name,
                        thumbnailUrl: artist.thumbnailUrl,
                      });
                    }}
                  />
                ))}
              </CarouselSection>
            </div>
          )}

          {mergedRecommendedTracks.length > 0 && (
            <section data-testid="search-recommended-for-you" className="space-y-2.5">
              <h2 className="text-[18px] font-bold tracking-tight pm-text-primary">
                Recomendado para ti
              </h2>
              <div className="grid grid-cols-1 gap-x-6 md:grid-cols-2">
                {mergedRecommendedTracks.slice(0, 8).map((track, idx) => (
                  <TrackListRow
                    key={`rec-row-${track.id}`}
                    track={track}
                    index={idx}
                    queueContext={mergedRecommendedTracks}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* 5 Scope Filter Tabs */}
      {hasSearchText && (
        <div
          role="tablist"
          aria-label="Filtros de búsqueda"
          className="flex flex-nowrap gap-4 overflow-x-auto pb-0.5 pm-no-scrollbar sm:flex-wrap sm:overflow-visible sm:pb-0"
        >
          {scopes.map((scope) => {
            const active = searchScope === scope;
            const count = scopeCount(scope);
            return (
              <button
                key={scope}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSearchScope(scope)}
                className="pm-tab-liner pm-compact-btn pm-pressable inline-flex h-8 shrink-0 items-center gap-1.5 text-xs"
              >
                <span>{scope}</span>
                {count > 0 && scope !== 'Todo' && (
                  <span className="tabular-nums text-[10px] opacity-65">{count}</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Responsive Search Skeletons while fetching */}
      {hasSearchText && isSearching && searchResults.songs.length === 0 && !bestResult && (
        <div data-testid="search-loading-skeleton" className="space-y-2.5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={`search-sk-${i}`} className="flex items-center gap-3 rounded-[12px] py-1.5">
              <div className="pm-skeleton-shimmer h-12 w-12 shrink-0 rounded-[10px]" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="pm-skeleton-shimmer h-3.5 w-3/5 rounded" />
                <div className="pm-skeleton-shimmer h-2.5 w-2/5 rounded" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Epic Hero Spotlight + Top Songs for "Todo" */}
      {searchScope === 'Todo' && bestResult ? (
        <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12 lg:gap-6">
          <section className="flex flex-col space-y-2.5 lg:col-span-5">
            <h2 className="text-[18px] font-bold tracking-tight pm-text-primary">
              Mejor resultado
            </h2>
            {bestResult.kind === 'artist' ? (
              <div
                data-testid="best-result-card"
                data-surface="content"
                role="button"
                tabIndex={0}
                onMouseEnter={() => {
                  prefetchArtistDetail(bestResult.item.id, {
                    name: bestResult.item.name,
                    thumbnailUrl: bestResult.item.thumbnailUrl,
                  });
                  const heroSong =
                    bestArtistHeroMeta?.topSong ??
                    searchResults.songs.find((s) =>
                      s.artists.some((a) => a.name.toLowerCase() === bestResult.item.name.toLowerCase())
                    ) ??
                    searchResults.songs[0];
                  if (heroSong) prefetchTrackStream(heroSong);
                }}
                onClick={() => {
                  addRecentSearchArtist({
                    id: bestResult.item.id,
                    name: bestResult.item.name,
                    thumbnailUrl: bestResult.item.thumbnailUrl,
                  });
                  void openArtistDetail(bestResult.item.id, {
                    name: bestResult.item.name,
                    thumbnailUrl: bestResult.item.thumbnailUrl,
                  });
                }}
                {...getMiddleClickQueueProps(
                  () => {
                    const stNow = usePMusicStore.getState();
                    const art = bestResult.item;
                    if (bestArtistHeroMeta?.topSong) {
                      stNow.addTracksToQueue([bestArtistHeroMeta.topSong], art.name);
                      return;
                    }
                    const matching = searchResults.songs.filter((s) =>
                      s.artists.some((a) => a.name.toLowerCase() === art.name.toLowerCase())
                    );
                    if (matching.length > 0) {
                      stNow.addTracksToQueue(matching, art.name);
                      return;
                    }
                    void stNow.enqueueCollectionItem({
                      key: `artist:${art.id}`,
                      kind: 'playlist',
                      id: art.id,
                      title: art.name,
                      thumbnailUrl: art.thumbnailUrl,
                      tracks: searchResults.songs.slice(0, 5),
                    });
                  },
                  { ignoreInteractiveChild: true }
                )}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void openArtistDetail(bestResult.item.id, {
                      name: bestResult.item.name,
                      thumbnailUrl: bestResult.item.thumbnailUrl,
                    });
                  }
                }}
                className="pm-artist-banner-card group relative flex min-h-[250px] flex-1 cursor-pointer flex-col justify-end overflow-hidden rounded-[22px] p-5 shadow-2xl sm:p-6 lg:min-h-[296px]"
              >
                {/* Full-bleed thematic Artist Banner matching ArtistDetail hero aesthetic */}
                {(bestArtistHeroMeta?.bannerUrl || bestResult.item.thumbnailUrl) && (
                  <img
                    data-testid="best-result-artist-banner"
                    src={optimizeArtworkUrl(
                      bestArtistHeroMeta?.bannerUrl ?? bestResult.item.thumbnailUrl,
                      'banner'
                    )}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-[1px] h-[calc(100%+2px)] w-[calc(100%+2px)] object-cover object-[50%_20%]"
                  />
                )}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-[1px] bg-gradient-to-t from-black/95 via-black/45 to-black/15"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-[1px] bg-gradient-to-r from-black/75 via-black/20 to-transparent"
                />
                <div className="relative z-10 mt-auto flex flex-col gap-3.5 pt-10">
                  <div className="w-full min-w-0">
                    <h3
                      data-testid="best-result-artist-name"
                      className="break-words text-[clamp(1.45rem,2.6vw,2.15rem)] font-black leading-[1.06] tracking-tight text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.85)]"
                    >
                      {bestResult.item.name}
                    </h3>
                    {bestArtistCompactListeners ? (
                      <div
                        data-testid="artist-listeners-badge"
                        title={bestArtistRawListeners ?? bestArtistCompactListeners}
                        aria-label={bestArtistRawListeners ?? bestArtistCompactListeners}
                        className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-white/85 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]"
                      >
                        <Headphones className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{bestArtistCompactListeners}</span>
                      </div>
                    ) : (
                      <p className="mt-1.5 text-xs font-medium text-white/80 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
                        Perfil oficial
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        addRecentSearchArtist({
                          id: bestResult.item.id,
                          name: bestResult.item.name,
                          thumbnailUrl: bestResult.item.thumbnailUrl,
                        });
                        void openArtistDetail(bestResult.item.id, {
                          name: bestResult.item.name,
                          thumbnailUrl: bestResult.item.thumbnailUrl,
                        });
                      }}
                      className="pm-compact-btn pm-pressable inline-flex h-9 items-center gap-1 bg-transparent px-0 text-xs font-bold text-white/90 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] transition-colors hover:text-white"
                    >
                      <span>Ver artista</span>
                      <ChevronRight className="h-3.5 w-3.5 opacity-75" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Reproducir ${bestResult.item.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        const song =
                          bestArtistHeroMeta?.topSong ??
                          searchResults.songs.find((s) =>
                            s.artists.some((a) => a.name.toLowerCase() === bestResult.item.name.toLowerCase())
                          ) ??
                          searchResults.songs[0];
                        if (song) {
                          const pool = searchResults.songs.some((s) => s.id === song.id)
                            ? searchResults.songs
                            : [song, ...searchResults.songs];
                          void playTrack(song, pool);
                        }
                      }}
                      className="pm-btn-primary pm-compact-btn pm-pressable flex h-11 w-11 items-center justify-center rounded-full shadow-2xl"
                    >
                      <Play className="h-4.5 w-4.5 translate-x-[1px] fill-current" />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              bestResult.kind === 'song' && (
                <div
                  data-testid="best-result-card"
                  data-surface="content"
                  role="button"
                  tabIndex={0}
                  onMouseEnter={() => prefetchTrackStream(bestResult.item)}
                  {...getMiddleClickQueueProps(
                    () => usePMusicStore.getState().addTracksToQueue([bestResult.item]),
                    { ignoreInteractiveChild: true }
                  )}
                  onClick={() => {
                    addRecentSearchTrack(bestResult.item);
                    void playTrack(bestResult.item, [bestResult.item]);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      addRecentSearchTrack(bestResult.item);
                      void playTrack(bestResult.item, [bestResult.item]);
                    }
                  }}
                  className="pm-hover pm-theme-cream-surface group relative flex flex-1 cursor-pointer flex-col justify-between overflow-hidden rounded-[22px] bg-[#141414] p-5 shadow-2xl sm:p-6"
                >
                  {(bestResult.item.thumbnailHighUrl || bestResult.item.thumbnailUrl) && (
                    <img
                      src={bestResult.item.thumbnailHighUrl ?? bestResult.item.thumbnailUrl}
                      alt=""
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-10 -top-10 h-56 w-56 rounded-full object-cover opacity-20 blur-3xl transition-opacity duration-300 group-hover:opacity-30"
                    />
                  )}
                  <div className="relative z-10 flex items-center gap-4">
                    <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-[14px] shadow-2xl sm:h-24 sm:w-24">
                      <TrackArtwork
                        trackId={bestResult.item.id}
                        src={
                          bestResult.item.thumbnailHighUrl ??
                          bestResult.item.thumbnailUrl
                        }
                        title={bestResult.item.title}
                        artistName={bestResult.item.artists[0]?.name}
                        artistId={bestResult.item.artists[0]?.id}
                        alt={bestResult.item.title}
                        variant="card"
                        imgClassName="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="inline-flex items-center rounded-full bg-white/[0.09] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-white/85">
                        Canción
                      </span>
                      <h3 className="mt-2 truncate text-[22px] font-black leading-tight tracking-tight pm-text-primary sm:text-[26px]">
                        {bestResult.item.title}
                      </h3>
                      <div
                        className="mt-1 truncate text-xs font-medium pm-text-secondary"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ArtistLinks
                          artists={bestResult.item.artists}
                          linkClassName="hover:underline hover:text-[var(--pm-text-primary)]"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="relative z-10 mt-5 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      aria-label={`Reproducir ${bestResult.item.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        addRecentSearchTrack(bestResult.item);
                        void playTrack(bestResult.item, [bestResult.item]);
                      }}
                      className="pm-btn-primary pm-compact-btn pm-pressable inline-flex h-10 items-center gap-2 rounded-full px-5 text-xs font-bold shadow-lg"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>Reproducir</span>
                    </button>
                  </div>
                </div>
              )
            )}
          </section>

          <section className="space-y-2.5 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-bold tracking-tight pm-text-primary">
                Canciones principales
              </h2>
              {searchResults.songs.length > 5 && (
                <button
                  type="button"
                  onClick={() => setSearchScope('Canciones')}
                  className="pm-compact-btn text-xs font-semibold pm-text-secondary hover:text-[var(--pm-text-primary)] hover:underline"
                >
                  Ver todas ({searchResults.songs.length})
                </button>
              )}
            </div>
            <div className="pm-tracklist-card">
              {searchResults.songs.slice(0, 5).map((track, idx) => (
                <TrackListRow
                  key={track.id}
                  track={track}
                  index={idx}
                  queueContext={[track]}
                />
              ))}
            </div>
          </section>
        </div>
      ) : (
        (searchScope === 'Artistas' || searchScope === 'Canciones') &&
        bestResult && (
          <section className="space-y-2.5">
            <h2 className="text-[18px] font-bold pm-text-primary">
              Mejor resultado
            </h2>
            <div
              data-testid="best-result-card"
              data-surface="content"
              className="pm-theme-cream-surface flex items-center justify-between gap-3.5 rounded-[16px] bg-[#141414] p-3.5 sm:p-4"
            >
              {bestResult.kind === 'artist' ? (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    void openArtistDetail(bestResult.item.id, {
                      name: bestResult.item.name,
                      thumbnailUrl: bestResult.item.thumbnailUrl,
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void openArtistDetail(bestResult.item.id, {
                        name: bestResult.item.name,
                        thumbnailUrl: bestResult.item.thumbnailUrl,
                      });
                    }
                  }}
                  className="pm-artist-banner-card group relative flex min-h-[160px] w-full cursor-pointer flex-col items-start justify-end gap-3.5 overflow-hidden rounded-[18px] p-5 sm:flex-row sm:items-end sm:justify-between"
                >
                  {(bestArtistHeroMeta?.bannerUrl || bestResult.item.thumbnailUrl) && (
                    <img
                      src={optimizeArtworkUrl(
                        bestArtistHeroMeta?.bannerUrl ?? bestResult.item.thumbnailUrl,
                        'banner'
                      )}
                      alt=""
                      aria-hidden="true"
                      className="pointer-events-none absolute -inset-[1px] h-[calc(100%+2px)] w-[calc(100%+2px)] object-cover object-[50%_20%]"
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-[1px] bg-gradient-to-t from-black/95 via-black/45 to-black/15"
                  />
                  <div className="relative z-10 min-w-0 flex-1">
                    <h3
                      data-testid="best-result-artist-name"
                      className="mt-1.5 break-words text-[clamp(1.35rem,2.4vw,1.9rem)] font-black leading-[1.06] text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)]"
                    >
                      {bestResult.item.name}
                    </h3>
                    {bestArtistCompactListeners ? (
                      <div
                        data-testid="artist-listeners-badge"
                        title={bestArtistRawListeners ?? bestArtistCompactListeners}
                        aria-label={bestArtistRawListeners ?? bestArtistCompactListeners}
                        className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-white/85"
                      >
                        <Headphones className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{bestArtistCompactListeners}</span>
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-white/80">Perfil oficial</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void openArtistDetail(bestResult.item.id, {
                        name: bestResult.item.name,
                        thumbnailUrl: bestResult.item.thumbnailUrl,
                      });
                    }}
                    className="pm-btn-primary pm-compact-btn pm-pressable relative z-10 shrink-0 rounded-full px-4 py-2 text-xs font-bold shadow-xl"
                  >
                    Ver perfil
                  </button>
                </div>
              ) : (
                bestResult.kind === 'song' && (
                  <>
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-[12px] sm:h-20 sm:w-20">
                        <TrackArtwork
                          trackId={bestResult.item.id}
                          src={bestResult.item.thumbnailHighUrl ?? bestResult.item.thumbnailUrl}
                          title={bestResult.item.title}
                          artistName={bestResult.item.artists[0]?.name}
                          artistId={bestResult.item.artists[0]?.id}
                          alt={bestResult.item.title}
                          variant="card"
                          imgClassName="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold uppercase tracking-[0.12em] pm-text-tertiary">
                          Canción
                        </span>
                        <h3 className="mt-0.5 truncate text-[18px] font-extrabold pm-text-primary sm:text-[21px]">
                          {bestResult.item.title}
                        </h3>
                        <div className="truncate text-xs pm-text-secondary">
                          <ArtistLinks
                            artists={bestResult.item.artists}
                            linkClassName="hover:underline hover:text-[var(--pm-text-primary)]"
                          />
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Reproducir ${bestResult.item.title}`}
                      onClick={() =>
                        void playTrack(bestResult.item, [bestResult.item])
                      }
                      className="pm-btn-primary pm-compact-btn pm-pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-lg"
                    >
                      <Play className="h-4.5 w-4.5 translate-x-[1px] fill-current" />
                    </button>
                  </>
                )
              )}
            </div>
          </section>
        )
      )}

      {/* Full Songs List in Canciones tab OR remaining songs in Todo */}
      {searchScope === 'Canciones' && (
        <section className="space-y-2">
          <h2 className="text-[18px] font-bold pm-text-primary">
            Todas las canciones
          </h2>
          {searchResults.songs.length > 24 ? (
            <VirtualizedTrackList
              listKey="search-songs"
              items={searchResults.songs}
              rowHeight={66}
              initialChunk={16}
              overscan={6}
              getKey={(track) => track.id}
              className="space-y-0.5"
              renderRow={(track, idx) => (
                <TrackListRow
                  key={track.id}
                  track={track}
                  index={idx}
                  queueContext={[track]}
                />
              )}
            />
          ) : (
            <div className="space-y-0.5">
              {searchResults.songs.map((track, idx) => (
                <TrackListRow
                  key={track.id}
                  track={track}
                  index={idx}
                  queueContext={[track]}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Artists Carousel — prominently right below Hero */}
      {(searchScope === 'Todo' || searchScope === 'Artistas') &&
        searchResults.artists.length > 0 && (
          <CarouselSection title="Artistas">
            {searchResults.artists.map((artist) => (
              <CoverCard
                key={artist.id}
                image={artist.thumbnailUrl}
                title={artist.name}
                subtitle={artist.subscribersText ?? 'Artista'}
                round
                frameless
                onPrefetch={() =>
                  prefetchArtistDetail(artist.id, {
                    name: artist.name,
                    thumbnailUrl: artist.thumbnailUrl,
                  })
                }
                onOpen={() => {
                  addRecentSearchArtist({
                    id: artist.id,
                    name: artist.name,
                    thumbnailUrl: artist.thumbnailUrl,
                  });
                  void openArtistDetail(artist.id, {
                    name: artist.name,
                    thumbnailUrl: artist.thumbnailUrl,
                  });
                }}
              />
            ))}
          </CarouselSection>
        )}

      {/* Albums Carousel */}
      {(searchScope === 'Todo' || searchScope === 'Álbumes') &&
        searchResults.albums.length > 0 && (
          <CarouselSection title="Álbumes">
            {searchResults.albums.map((album) => (
              <CoverCard
                key={album.id}
                image={album.thumbnailUrl}
                title={album.title}
                frameless
                selectableCollection={{
                  key: `album:${album.id}`,
                  kind: 'album',
                  id: album.id,
                  title: album.title,
                  artist: album.artists?.[0]?.name,
                  thumbnailUrl: album.thumbnailUrl,
                }}
                subtitleNode={
                  <span>
                    {album.year ? `${album.year} · ` : ''}
                    <ArtistLinks
                      artists={album.artists}
                      linkClassName="hover:underline hover:text-[var(--pm-text-primary)]"
                    />
                  </span>
                }
                onPrefetch={() =>
                  prefetchAlbumDetail(album.id, {
                    title: album.title,
                    artist: album.artists?.[0]?.name,
                    thumbnailUrl: album.thumbnailUrl,
                  })
                }
                onOpen={() =>
                  void openAlbumDetail(album.id, {
                    title: album.title,
                    artist: album.artists?.[0]?.name,
                  })
                }
              />
            ))}
          </CarouselSection>
        )}

      {/* Remaining Songs in Todo — clean single-column virtualized layout */}
      {searchScope === 'Todo' && searchResults.songs.length > 5 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[18px] font-bold tracking-tight pm-text-primary">
              Más canciones
            </h2>
            {searchResults.songs.length > 20 && (
              <button
                type="button"
                onClick={() => setSearchScope('Canciones')}
                className="pm-compact-btn text-xs font-semibold pm-text-secondary hover:text-[var(--pm-text-primary)] hover:underline"
              >
                Ver todas ({searchResults.songs.length})
              </button>
            )}
          </div>
          {searchResults.songs.length - 5 > 16 ? (
            <VirtualizedTrackList
              listKey={`search-more-${searchQuery.trim().toLowerCase()}`}
              items={searchResults.songs.slice(5)}
              rowHeight={66}
              initialChunk={15}
              overscan={6}
              getKey={(track) => track.id}
              className="pm-tracklist-card space-y-0.5"
              renderRow={(track, idx) => (
                <TrackListRow
                  key={track.id}
                  track={track}
                  index={idx + 5}
                  queueContext={[track]}
                />
              )}
            />
          ) : (
            <div className="pm-tracklist-card space-y-0.5">
              {searchResults.songs.slice(5).map((track, idx) => (
                <TrackListRow
                  key={track.id}
                  track={track}
                  index={idx + 5}
                  queueContext={[track]}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Playlists Carousel */}
      {(searchScope === 'Todo' || searchScope === 'Playlists') &&
        searchResults.playlists.length > 0 && (
          <CarouselSection title="Playlists">
            {searchResults.playlists.map((pl) => (
              <CoverCard
                key={pl.id}
                image={pl.thumbnailUrl}
                title={pl.title}
                subtitle={`${pl.author ?? 'pMusic'} · ${pl.trackCount ?? 0} canciones`}
                frameless
                selectableCollection={{
                  key: `playlist:${pl.id}`,
                  kind: 'playlist',
                  id: pl.id,
                  title: pl.title,
                  artist: pl.author,
                  thumbnailUrl: pl.thumbnailUrl,
                }}
                onPrefetch={() => prefetchPlaylistDetail(pl.id)}
                onOpen={() =>
                  void openPlaylistDetail(pl.id, {
                    title: pl.title,
                    author: pl.author,
                    thumbnailUrl: pl.thumbnailUrl,
                    trackCount: pl.trackCount,
                  })
                }
              />
            ))}
          </CarouselSection>
        )}
    </div>
  );
});
SearchScreen.displayName = 'SearchScreen';

export const LibraryScreen: React.FC = React.memo(() => {
  const {
    activeTab,
    activeDetailView,
    nowPlayingOpen,
    createPlaylistModalOpen,
    spotlightOpen,
    mobileHubOpen,
    libraryCategory,
    libraryFilterQuery,
    playlists,
    sharedPlaylists,
    playlistAppearances,
    importProgress,
    importResult,
    importActiveName,
    likedTracks,
    favoriteArtists,
    playHistory,
    offlineEntries,
    offlineTrackMeta,
    offlineTrackQualityMap,
    searchResults,
    homeShelves,
    queue,
    currentTrack,
    setLibraryCategory,
    setLibraryFilterQuery,
    setCreatePlaylistModalOpen,
    setImportModalOpen,
    addTracksToPlaylistBatch,
    openLocalPlaylistDetail,
    openSharedPlaylistDetail,
    openAlbumDetail,
    prefetchAlbumDetail,
    openPlaylistContextMenu,
    openArtistDetail,
    prefetchArtistDetail,
    toggleFavoriteArtist,
    removeOfflineTrack,
    clearAllOfflineTracks,
    playTrack,
    playCollection,
    recordPlaylistPlay,
    showToast,
  } = usePMusicStore(
    useShallow((s) => ({
      activeTab: s.activeTab,
      activeDetailView: s.activeDetailView,
      nowPlayingOpen: s.nowPlayingOpen,
      createPlaylistModalOpen: s.createPlaylistModalOpen,
      spotlightOpen: s.spotlightOpen,
      mobileHubOpen: s.mobileHubOpen,
      libraryCategory: s.libraryCategory,
      libraryFilterQuery: s.libraryFilterQuery,
      playlists: s.playlists,
      sharedPlaylists: s.sharedPlaylists,
      playlistAppearances: s.playlistAppearances,
      importProgress: s.importProgress,
      importResult: s.importResult,
      importActiveName: s.importActiveName,
      likedTracks: s.likedTracks,
      favoriteArtists: s.favoriteArtists,
      playHistory: s.playHistory,
      offlineEntries: s.offlineEntries,
      offlineTrackMeta: s.offlineTrackMeta,
      offlineTrackQualityMap: s.offlineTrackQualityMap,
      searchResults: s.searchResults,
      homeShelves: s.homeShelves,
      queue: s.queue,
      currentTrack: s.currentTrack,
      setLibraryCategory: s.setLibraryCategory,
      setLibraryFilterQuery: s.setLibraryFilterQuery,
      setCreatePlaylistModalOpen: s.setCreatePlaylistModalOpen,
      setImportModalOpen: s.setImportModalOpen,
      addTracksToPlaylistBatch: s.addTracksToPlaylistBatch,
      openLocalPlaylistDetail: s.openLocalPlaylistDetail,
      openSharedPlaylistDetail: s.openSharedPlaylistDetail,
      openAlbumDetail: s.openAlbumDetail,
      prefetchAlbumDetail: s.prefetchAlbumDetail,
      openPlaylistContextMenu: s.openPlaylistContextMenu,
      openArtistDetail: s.openArtistDetail,
      prefetchArtistDetail: s.prefetchArtistDetail,
      toggleFavoriteArtist: s.toggleFavoriteArtist,
      removeOfflineTrack: s.removeOfflineTrack,
      clearAllOfflineTracks: s.clearAllOfflineTracks,
      playTrack: s.playTrack,
      playCollection: s.playCollection,
      recordPlaylistPlay: s.recordPlaylistPlay,
      showToast: s.showToast,
    }))
  );

  const [showMobileFilter, setShowMobileFilter] = useState(false);
  const librarySearchInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmClearAllOffline, setConfirmClearAllOffline] = useState(false);
  const [dragOverPlaylistId, setDragOverPlaylistId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<'recent' | 'alpha' | 'tracks'>('recent');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        return localStorage.getItem('pmusic_library_view_v2') === 'list' ? 'list' : 'grid';
      }
    } catch {
      // ignore storage errors
    }
    return 'grid';
  });

  const toggleViewMode = () => {
    setViewMode((prev) => {
      const next = prev === 'list' ? 'grid' : 'list';
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('pmusic_library_view_v2', next);
        }
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const cycleSortBy = () => {
    setSortBy((prev) =>
      prev === 'recent' ? 'alpha' : prev === 'alpha' ? 'tracks' : 'recent'
    );
  };

  const categories: Array<{ id: LibraryCategoryTab; label: string }> = [
    { id: 'Todo', label: 'Todo' },
    { id: 'Playlists', label: 'Listas' },
    { id: 'Álbumes', label: 'Álbumes' },
    { id: 'Artistas', label: 'Artistas' },
  ];

  const isSubView =
    libraryCategory === 'Me gusta' ||
    libraryCategory === 'Descargas' ||
    libraryCategory === 'Historial';

  const filterNorm = libraryFilterQuery.trim().toLowerCase();

  // Build O(1) track metadata lookup covering cached offline snapshots, playlists, likes, history & queues
  const trackMetaLookup = useMemo(() => {
    const map = new Map<string, Track>();
    const registerTrackMeta = (tr?: Track | null) => {
      if (!tr?.id) return;
      const prev = map.get(tr.id);
      if (!prev || (!prev.thumbnailUrl && (tr.thumbnailHighUrl || tr.thumbnailUrl))) {
        map.set(tr.id, tr);
      }
    };
    for (const meta of Object.values(offlineTrackMeta)) registerTrackMeta(meta);
    registerTrackMeta(currentTrack);
    for (const tr of queue) registerTrackMeta(tr);
    for (const pl of playlists) {
      for (const tr of pl.tracks) registerTrackMeta(tr);
    }
    for (const spl of sharedPlaylists) {
      for (const tr of spl.tracks) registerTrackMeta(tr);
    }
    for (const l of likedTracks) registerTrackMeta(l.track);
    for (const h of playHistory) registerTrackMeta(h.track);
    for (const tr of searchResults.songs) registerTrackMeta(tr);
    for (const shelf of homeShelves) {
      for (const tr of shelf.tracks ?? []) registerTrackMeta(tr);
    }
    return map;
  }, [
    offlineTrackMeta,
    currentTrack,
    queue,
    playlists,
    sharedPlaylists,
    likedTracks,
    playHistory,
    searchResults.songs,
    homeShelves,
  ]);

  const resolvedOfflineItems = useMemo(
    () =>
      offlineEntries
        .map((entry) => {
          const resolvedTrack = trackMetaLookup.get(entry.trackId) ?? null;
          const displayTitle = resolvedTrack?.title?.trim() || entry.trackId;
          const displayArtist =
            resolvedTrack?.artists?.map((a) => a.name).filter(Boolean).join(', ') ||
            'Disponible sin conexión';
          return {
            entry,
            track: resolvedTrack,
            displayTitle,
            displayArtist,
          };
        })
        .filter(
          (item) =>
            !filterNorm ||
            item.displayTitle.toLowerCase().includes(filterNorm) ||
            item.displayArtist.toLowerCase().includes(filterNorm)
        ),
    [offlineEntries, trackMetaLookup, filterNorm]
  );

  const playableOfflineTracks = useMemo<Track[]>(
    () =>
      resolvedOfflineItems
        .map((item) => item.track)
        .filter((tr): tr is Track => Boolean(tr?.id)),
    [resolvedOfflineItems]
  );
  const totalOfflineBytes = useMemo(
    () => offlineEntries.reduce((acc, e) => acc + (e.sizeBytes || 0), 0),
    [offlineEntries]
  );
  const totalOfflineSizeLabel =
    totalOfflineBytes >= 1024 * 1024
      ? `${(totalOfflineBytes / (1024 * 1024)).toFixed(1)} MB`
      : totalOfflineBytes > 0
        ? `${Math.max(1, Math.round(totalOfflineBytes / 1024))} KB`
        : '';

  const filteredPlaylists = useMemo(
    () =>
      playlists
        .filter((p) => !filterNorm || p.name.toLowerCase().includes(filterNorm))
        .slice()
        .sort((a, b) => {
          if (sortBy === 'alpha') return a.name.localeCompare(b.name, 'es');
          if (sortBy === 'tracks') return b.tracks.length - a.tracks.length;
          return (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt);
        }),
    [playlists, filterNorm, sortBy]
  );
  const filteredSharedPlaylists = useMemo(
    () =>
      sharedPlaylists
        .filter(
          (sp) =>
            (!sp.shareCode ||
              !playlists.some((lp) => lp.shareCode?.toUpperCase() === sp.shareCode?.toUpperCase())) &&
            (!filterNorm || sp.name.toLowerCase().includes(filterNorm))
        )
        .slice()
        .sort((a, b) => {
          if (sortBy === 'alpha') return a.name.localeCompare(b.name, 'es');
          if (sortBy === 'tracks') return b.tracks.length - a.tracks.length;
          return 0;
        }),
    [sharedPlaylists, playlists, filterNorm, sortBy]
  );
  const totalUnifiedPlaylistCount = filteredPlaylists.length + filteredSharedPlaylists.length;

  const liveImportActive = Boolean(importProgress && importProgress.phase !== 'done');
  const liveImportReady = Boolean(!liveImportActive && importResult);
  const liveImportTitle =
    importProgress?.playlistName || importResult?.name || importActiveName || 'Importando lista';
  const showLiveImportCard =
    (liveImportActive || liveImportReady) &&
    (!filterNorm || liveImportTitle.toLowerCase().includes(filterNorm));

  const filteredLikes = useMemo(
    () =>
      likedTracks.filter(
        (l) =>
          !filterNorm ||
          l.track.title.toLowerCase().includes(filterNorm) ||
          l.track.artists.some((a) => a.name.toLowerCase().includes(filterNorm))
      ),
    [likedTracks, filterNorm]
  );
  const likedQueueContext = useMemo(
    () => filteredLikes.map((l) => l.track),
    [filteredLikes]
  );

  const filteredArtists = useMemo(
    () =>
      favoriteArtists
        .filter((a) => !filterNorm || a.artistName.toLowerCase().includes(filterNorm))
        .slice()
        .sort((a, b) =>
          sortBy === 'alpha' ? a.artistName.localeCompare(b.artistName, 'es') : 0
        ),
    [favoriteArtists, filterNorm, sortBy]
  );

  const filteredAlbums = useMemo(() => {
    const rawAlbums: AlbumSummary[] = [];
    const derivedMap = new Map<string, { album: AlbumSummary; trackCount: number }>();

    for (const shelf of homeShelves) {
      for (const al of shelf.albums ?? []) {
        if (al?.id && al?.title) rawAlbums.push(al);
      }
    }

    const collectFromTrack = (tr?: Track | null) => {
      if (!tr?.album?.id || !tr?.album?.name) return;
      const key = `${tr.album.name.toLowerCase().trim()}::${(tr.artists[0]?.name ?? '').toLowerCase().trim()}`;
      const existing = derivedMap.get(key);
      if (existing) {
        existing.trackCount += 1;
        if (!existing.album.thumbnailUrl && (tr.thumbnailHighUrl || tr.thumbnailUrl)) {
          existing.album.thumbnailUrl = tr.thumbnailHighUrl ?? tr.thumbnailUrl;
        }
        return;
      }
      derivedMap.set(key, {
        trackCount: 1,
        album: {
          id: tr.album.id,
          title: tr.album.name,
          artists: tr.artists.length > 0 ? tr.artists : [{ id: undefined, name: 'Artista' }],
          thumbnailUrl: tr.thumbnailHighUrl ?? tr.thumbnailUrl,
        },
      });
    };

    for (const l of likedTracks) collectFromTrack(l.track);
    for (const pl of playlists) {
      for (const tr of pl.tracks) collectFromTrack(tr);
    }
    for (const h of playHistory) collectFromTrack(h.track);
    for (const entry of derivedMap.values()) {
      if (entry.trackCount >= 2) {
        rawAlbums.push({ ...entry.album, trackCount: entry.trackCount });
      }
    }

    return filterFeaturedAlbums(rawAlbums)
      .filter((al) => {
        const artistLabel = al.artists?.map((a) => a.name).join(', ') ?? '';
        return (
          !filterNorm ||
          al.title.toLowerCase().includes(filterNorm) ||
          artistLabel.toLowerCase().includes(filterNorm)
        );
      })
      .slice()
      .sort((a, b) => (sortBy === 'alpha' ? a.title.localeCompare(b.title, 'es') : 0));
  }, [homeShelves, likedTracks, playlists, playHistory, filterNorm, sortBy]);

  const likedHeroCover =
    likedTracks[0]?.track.thumbnailHighUrl ?? likedTracks[0]?.track.thumbnailUrl ?? '';
  const recentHeroCover =
    playHistory[0]?.track.thumbnailHighUrl ?? playHistory[0]?.track.thumbnailUrl ?? '';
  const offlineHeroCover =
    playableOfflineTracks[0]?.thumbnailHighUrl ?? playableOfflineTracks[0]?.thumbnailUrl ?? '';

  const sortLabel =
    sortBy === 'alpha' ? 'A–Z' : sortBy === 'tracks' ? 'Más pistas' : 'Recientes';

  const visibleOfflineItems =
    libraryCategory === 'Todo' ? resolvedOfflineItems.slice(0, 6) : resolvedOfflineItems;

  const renderOfflineRow = ({
    entry,
    track,
    displayTitle,
    displayArtist,
  }: (typeof resolvedOfflineItems)[number]) => {
    const sizeLabel =
      entry.sizeBytes > 1024 * 1024
        ? `${(entry.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(entry.sizeBytes / 1024))} KB`;
    const savedQuality = offlineTrackQualityMap[entry.trackId];
    const qIsFlac = savedQuality?.tier === 'hires' || savedQuality?.tier === 'lossless';
    const qLabel = !savedQuality
      ? null
      : savedQuality.tier === 'hires'
        ? 'FLAC Hi-Res'
        : savedQuality.tier === 'lossless'
          ? 'FLAC'
          : savedQuality.tier === 'low'
            ? 'Ahorro'
            : savedQuality.tier === 'medium'
              ? 'Media'
              : 'Alta';
    const qDetail = !savedQuality
      ? ''
      : qIsFlac
        ? [
            savedQuality.bitDepth ? `${savedQuality.bitDepth}-bit` : null,
            savedQuality.sampleRateHz
              ? `${Number((savedQuality.sampleRateHz / 1000).toFixed(1))} kHz`
              : null,
          ]
            .filter(Boolean)
            .join(' · ')
        : savedQuality.codec ?? '';
    return (
      <div
        key={entry.trackId}
        data-surface="content"
        data-testid={`offline-track-row-${entry.trackId}`}
        className="pm-hover sm:pm-surface-card group flex items-center justify-between gap-2.5 rounded-[12px] px-2 py-2 sm:px-3"
      >
        <button
          type="button"
          onClick={() => {
            if (track) void playTrack(track, playableOfflineTracks);
          }}
          className="pm-text-btn flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[9px] shadow-sm">
            <TrackArtwork
              trackId={entry.trackId}
              src={track?.thumbnailHighUrl ?? track?.thumbnailUrl}
              title={displayTitle}
              artistName={track?.artists[0]?.name}
              artistId={track?.artists[0]?.id}
              alt={displayTitle}
              variant="list"
              imgClassName="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-bold pm-text-primary">
              {displayTitle}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs pm-text-tertiary">
              <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                <Check className="h-2.5 w-2.5" />
              </span>
              <span className="truncate">
                {displayArtist} · {sizeLabel}
              </span>
              {qLabel && (
                <span
                  data-testid={`offline-quality-${entry.trackId}`}
                  title={qDetail ? `${qLabel} · ${qDetail}` : qLabel}
                  className={`shrink-0 rounded-[5px] px-1.5 py-[1px] text-[9.5px] font-black uppercase leading-[14px] tracking-[0.06em] ${
                    qIsFlac
                      ? 'bg-cyan-400/15 text-cyan-300'
                      : 'bg-white/10 text-white/60'
                  }`}
                >
                  {qLabel}
                </span>
              )}
            </div>
          </div>
        </button>
        <button
          type="button"
          aria-label={`Borrar ${displayTitle} de descargas`}
          onClick={() => void removeOfflineTrack(entry.trackId)}
          className="pm-icon-btn pm-compact-btn pm-pressable flex h-8 shrink-0 items-center justify-center gap-1.5 px-1 text-xs font-semibold !text-rose-400 hover:!text-rose-300"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Borrar</span>
        </button>
      </div>
    );
  };

  const renderSmartHeroCard = ({
    testId,
    title,
    subtitle,
    coverUrl,
    fallbackGradient,
    icon,
    onOpen,
    onPlay,
    playLabel,
    onMiddleQueue,
  }: {
    testId: string;
    title: string;
    subtitle: string;
    coverUrl?: string;
    fallbackGradient: string;
    icon: React.ReactNode;
    onOpen: () => void;
    onPlay?: () => void;
    playLabel?: string;
    onMiddleQueue?: () => void;
  }) => {
    const middleProps = onMiddleQueue
      ? getMiddleClickQueueProps(onMiddleQueue, { ignoreInteractiveChild: true })
      : {};
    if (viewMode === 'list') {
      return (
        <article
          key={testId}
          data-testid={testId}
          data-surface="content"
          onClick={onOpen}
          {...middleProps}
          className="pm-hover sm:pm-surface-card group flex cursor-pointer items-center justify-between gap-2.5 rounded-[14px] px-2 py-2 transition-all sm:p-3.5"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div
              className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[12px] shadow-sm sm:h-13 sm:w-13"
              style={!coverUrl ? { background: fallbackGradient } : undefined}
            >
              {coverUrl && (
                <img
                  src={optimizeArtworkUrl(coverUrl, 'thumb')}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover blur-[7px] brightness-[0.62] saturate-150"
                />
              )}
              <span className="relative z-10 text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]">
                {icon}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-[15px] font-bold leading-tight pm-text-primary">
                {title}
              </h3>
              <p className="mt-0.5 truncate text-xs pm-text-tertiary">{subtitle}</p>
            </div>
          </div>
          {onPlay && (
            <button
              type="button"
              aria-label={playLabel ?? `Reproducir ${title}`}
              onClick={(e) => {
                e.stopPropagation();
                onPlay();
              }}
              className="pm-icon-btn pm-compact-btn pm-pressable flex h-8 w-8 shrink-0 items-center justify-center sm:h-9 sm:w-9"
            >
              <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
            </button>
          )}
        </article>
      );
    }

    return (
      <article
        key={testId}
        data-testid={testId}
        data-surface="content"
        onClick={onOpen}
        {...middleProps}
        className="pm-card-lift pm-pressable group relative cursor-pointer"
      >
        <div
          className="relative aspect-square w-full overflow-hidden rounded-[16px] shadow-[0_14px_34px_rgba(0,0,0,0.45)]"
          style={{ background: fallbackGradient }}
        >
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/28 via-transparent to-white/[0.05]" />
          <div className="relative z-10 flex h-full w-full items-center justify-center text-[#E5E5EC] drop-shadow-[0_6px_22px_rgba(0,0,0,0.45)]">
            {icon}
          </div>
        </div>
        <div className="mt-2 px-0.5">
          <h3 className="truncate text-[13.5px] font-bold leading-snug pm-text-primary">
            {title}
          </h3>
          <p className="tabular-nums truncate text-[11.5px] pm-text-tertiary">{subtitle}</p>
        </div>
      </article>
    );
  };

  if (isSubView) {
    const filteredHistory = playHistory.filter(
      (h) =>
        !filterNorm ||
        h.track.title.toLowerCase().includes(filterNorm) ||
        h.track.artists.some((a) => a.name.toLowerCase().includes(filterNorm))
    );
    const historyQueue = filteredHistory.map((h) => h.track);
    const isLikes = libraryCategory === 'Me gusta';
    const isOffline = libraryCategory === 'Descargas';
    const smartTitle = isLikes
      ? 'Canciones que te gustan'
      : isOffline
        ? 'En este dispositivo'
        : 'Escuchadas recientemente';
    const smartBadge = isOffline ? 'PLAYLIST OFFLINE' : 'PLAYLIST · TU BIBLIOTECA';
    const smartGradient = isLikes
      ? 'radial-gradient(circle at 28% 22%, rgba(88, 86, 214, 0.72) 0%, transparent 56%), radial-gradient(circle at 80% 78%, rgba(67, 56, 202, 0.78) 0%, transparent 62%), linear-gradient(145deg, #1b1742 0%, #100e26 52%, #1d1a4c 100%)'
      : isOffline
        ? 'radial-gradient(circle at 28% 24%, rgba(34, 138, 132, 0.68) 0%, transparent 56%), radial-gradient(circle at 78% 76%, rgba(22, 102, 98, 0.74) 0%, transparent 62%), linear-gradient(145deg, #0b2b29 0%, #071918 52%, #113e3b 100%)'
        : 'radial-gradient(circle at 26% 24%, rgba(194, 102, 32, 0.72) 0%, transparent 56%), radial-gradient(circle at 78% 76%, rgba(154, 72, 22, 0.76) 0%, transparent 62%), linear-gradient(145deg, #331908 0%, #1a0d05 52%, #4a230a 100%)';
    const smartTint = isLikes
      ? '88, 86, 214'
      : isOffline
        ? '34, 138, 132'
        : '194, 102, 32';
    const smartIcon = isLikes ? (
      <Heart className="h-[72px] w-[72px] fill-current sm:h-[84px] sm:w-[84px]" />
    ) : isOffline ? (
      <Download strokeWidth={2} className="h-[72px] w-[72px] sm:h-[84px] sm:w-[84px]" />
    ) : (
      <Clock strokeWidth={2} className="h-[72px] w-[72px] sm:h-[84px] sm:w-[84px]" />
    );
    const activeSmartTracks: Track[] = isLikes
      ? likedQueueContext
      : isOffline
        ? playableOfflineTracks
        : historyQueue;
    const totalDur = formatPlaylistDuration(
      activeSmartTracks.reduce((acc, t) => acc + (t.durationSec || 0), 0)
    );
    const countLabel = isOffline
      ? `${visibleOfflineItems.length} ${visibleOfflineItems.length === 1 ? 'descargada' : 'descargadas'}${
          totalOfflineSizeLabel ? ` · ${totalOfflineSizeLabel}` : ''
        }`
      : `${activeSmartTracks.length} ${activeSmartTracks.length === 1 ? 'pista' : 'pistas'}${
          totalDur ? ` · ${totalDur}` : ''
        }`;

    return (
      <div
        data-testid="library-smart-playlist-view"
        className="pm-page-enter space-y-6 pb-8"
      >
        <section
          data-surface="content"
          className="relative -mx-2.5 flex min-h-[260px] flex-col justify-end overflow-hidden bg-[var(--pm-bg-stage)] px-4 pt-[calc(5rem+var(--pm-safe-top,env(safe-area-inset-top)))] pb-5 sm:-mx-4 sm:min-h-[320px] sm:px-5 sm:pt-10 sm:pb-7 md:-mx-5 xl:-mx-7 xl:px-7"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: `radial-gradient(108% 92% at 16% 10%, rgba(${smartTint}, 0.85) 0%, rgba(${smartTint}, 0.36) 52%, transparent 88%), radial-gradient(82% 76% at 88% 14%, rgba(${smartTint}, 0.44) 0%, transparent 72%), linear-gradient(180deg, rgba(${smartTint}, 0.62) 0%, color-mix(in srgb, var(--pm-bg-stage) 52%, transparent) 62%, var(--pm-bg-stage) 100%)`,
            }}
          />

          <div className="relative z-10 space-y-4">
            <button
              type="button"
              onClick={() => setLibraryCategory('Todo')}
              className="pm-compact-btn pm-pressable inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold pm-text-secondary hover:bg-white/[0.1] hover:text-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Biblioteca</span>
            </button>

            <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
              <div className="flex min-w-0 flex-1 flex-row items-center gap-3.5 sm:items-end sm:gap-6">
                <div
                  className="relative flex h-[104px] w-[104px] shrink-0 items-center justify-center overflow-hidden rounded-[16px] shadow-[0_22px_50px_rgba(0,0,0,0.62)] sm:h-40 sm:w-40"
                  style={{ background: smartGradient }}
                >
                  <span className="relative z-10 text-[#E5E5EC] drop-shadow-[0_6px_20px_rgba(0,0,0,0.45)]">
                    {smartIcon}
                  </span>
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-[10.5px] font-bold uppercase tracking-[0.18em] pm-text-tertiary">
                    {smartBadge}
                  </div>
                  <h1 className="truncate text-[24px] font-black leading-[1.08] tracking-tight pm-text-primary sm:text-[34px] md:text-[40px]">
                    {smartTitle}
                  </h1>
                  <p className="tabular-nums text-xs pm-text-secondary sm:text-[13px]">
                    {countLabel}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {activeSmartTracks.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => void playCollection(activeSmartTracks, { isPlaylist: true })}
                  className="pm-accent-pill pm-compact-btn pm-pressable inline-flex h-10 items-center gap-2 rounded-full px-5 text-xs"
                >
                  <Play className="h-4 w-4 translate-x-[1px] fill-current" />
                  <span>Reproducir</span>
                </button>
                <button
                  type="button"
                  aria-label="Reproducir en aleatorio"
                  onClick={() => {
                    const shuffled = [...activeSmartTracks].sort(() => Math.random() - 0.5);
                    if (shuffled.length > 0) void playCollection(shuffled, { isPlaylist: true });
                  }}
                  className="pm-icon-btn pm-compact-btn pm-pressable inline-flex h-10 items-center gap-1.5 px-3 text-xs font-semibold"
                >
                  <Shuffle className="h-4 w-4" />
                  <span>Aleatorio</span>
                </button>
              </>
            )}
            {isOffline && visibleOfflineItems.length > 0 && (
              <button
                type="button"
                data-testid="clear-all-offline-btn"
                onClick={() => {
                  if (!confirmClearAllOffline) {
                    setConfirmClearAllOffline(true);
                    setTimeout(() => setConfirmClearAllOffline(false), 3500);
                    return;
                  }
                  setConfirmClearAllOffline(false);
                  void clearAllOfflineTracks();
                }}
                className={`pm-compact-btn pm-pressable inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition-colors ${
                  confirmClearAllOffline
                    ? 'bg-rose-500 text-white'
                    : 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{confirmClearAllOffline ? '¿Confirmar borrar todas?' : 'Borrar todas'}</span>
              </button>
            )}
          </div>

          <div className="pm-input flex h-9 w-full items-center gap-2 rounded-full px-3.5 sm:w-56">
            <Search className="h-3.5 w-3.5 shrink-0 pm-text-tertiary" />
            <input
              type="search"
              aria-label="Buscar en la playlist"
              placeholder="Buscar en la playlist..."
              value={libraryFilterQuery}
              onChange={(e) => setLibraryFilterQuery(e.target.value)}
              className="pm-text-btn w-full bg-transparent text-xs pm-text-primary placeholder:pm-text-tertiary focus:outline-none"
            />
            {libraryFilterQuery && (
              <button
                type="button"
                aria-label="Limpiar filtro"
                onClick={() => setLibraryFilterQuery('')}
                className="pm-compact-btn flex h-5 w-5 shrink-0 items-center justify-center rounded-full pm-text-tertiary hover:text-[var(--pm-text-primary)]"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        <div
          data-testid={isOffline ? 'library-downloads-section' : undefined}
          className="space-y-2"
        >
          <div data-testid="detail-tracklist-card" className="pm-tracklist-card">
            {isLikes ? (
              filteredLikes.length > 0 ? (
                <VirtualizedTrackList
                  listKey="liked-tracks"
                  items={filteredLikes}
                  rowHeight={66}
                  initialChunk={16}
                  overscan={6}
                  getKey={(item) => item.trackId}
                  renderRow={(item, idx) => (
                    <TrackListRow
                      key={item.trackId}
                      track={item.track}
                      index={idx}
                      queueContext={likedQueueContext}
                    />
                  )}
                  className="space-y-0.5"
                />
              ) : (
                <p className="p-6 text-center text-xs pm-text-tertiary">
                  Pulsa el icono del corazón en cualquier canción para guardarla aquí.
                </p>
              )
            ) : isOffline ? (
              visibleOfflineItems.length > 0 ? (
                visibleOfflineItems.length > 24 ? (
                  <VirtualizedTrackList
                    listKey="offline-downloads"
                    items={visibleOfflineItems}
                    rowHeight={68}
                    initialChunk={16}
                    overscan={6}
                    getKey={(item) => item.entry.trackId}
                    className="space-y-0.5"
                    renderRow={(item) => renderOfflineRow(item)}
                  />
                ) : (
                  <div className="space-y-0.5">
                    {visibleOfflineItems.map((item) => renderOfflineRow(item))}
                  </div>
                )
              ) : (
                <p className="p-6 text-center text-xs pm-text-tertiary">
                  Descarga canciones con el icono de flecha para escucharlas sin conexión.
                </p>
              )
            ) : filteredHistory.length > 0 ? (
              <VirtualizedTrackList
                listKey="recent-history"
                items={filteredHistory}
                rowHeight={66}
                initialChunk={16}
                overscan={6}
                getKey={(item) => item.id}
                renderRow={(item, idx) => (
                  <TrackListRow
                    key={item.id}
                    track={item.track}
                    index={idx}
                    queueContext={historyQueue}
                  />
                )}
                className="space-y-0.5"
              />
            ) : (
              <p className="p-6 text-center text-xs pm-text-tertiary">
                Tu historial alimenta automáticamente las recomendaciones.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pm-page-enter relative isolate space-y-5 sm:space-y-6">
      <div
        aria-hidden="true"
        data-testid="library-thematic-backdrop"
        className="pm-home-thematic-backdrop pointer-events-none"
      >
        <div className="pm-home-thematic-aurora" />
      </div>

      {/* Liner × pMusic Editorial Library Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h1 className="pm-liner-heading truncate text-[26px] sm:text-[32px]">
            Tu <span className="pm-liner-heading-accent">biblioteca</span>
          </h1>
          <p className="hidden text-[13px] pm-text-tertiary sm:block">
            Listas, álbumes, descargas y colección sincronizada en tiempo real
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            data-testid="library-create-playlist-btn"
            aria-label="Nueva playlist"
            onClick={() => setCreatePlaylistModalOpen(true)}
            className="pm-accent-pill pm-compact-btn pm-pressable hidden h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-xs sm:inline-flex"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>Crear lista</span>
          </button>
        </div>
      </div>

      {/* Unified Liner Filter, Search, Sort & View Command Bar */}
      <div
        data-testid="library-controls-bar"
        className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3"
      >
        <div
          role="tablist"
          aria-label="Categorías de biblioteca"
          className="flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 pm-no-scrollbar sm:w-auto sm:flex-wrap sm:overflow-visible sm:pb-0"
        >
          {categories.map((cat) => {
            const active = libraryCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setLibraryCategory(cat.id)}
                className={`pm-compact-btn pm-pressable inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-all ${
                  active
                    ? 'pm-accent-pill shadow-sm'
                    : 'pm-text-secondary hover:bg-white/[0.08] hover:text-[var(--pm-text-primary)]'
                }`}
              >
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
          {(() => {
            const searchExpanded = showMobileFilter || libraryFilterQuery.length > 0;
            return (
              <div
                data-testid="library-animated-search"
                data-expanded={searchExpanded ? 'true' : 'false'}
                className={`relative flex h-9 items-center overflow-hidden rounded-full transition-[width,background-color,padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  searchExpanded
                    ? 'pm-input w-[min(100%,220px)] gap-2 px-3 sm:w-56'
                    : 'w-9 justify-center bg-white/[0.06] px-0 hover:bg-white/[0.12]'
                }`}
              >
                <button
                  type="button"
                  data-testid="library-search-toggle-btn"
                  aria-label="Buscar en biblioteca"
                  aria-expanded={searchExpanded}
                  onClick={() => {
                    if (!searchExpanded) {
                      setShowMobileFilter(true);
                      window.setTimeout(() => librarySearchInputRef.current?.focus(), 60);
                    } else if (!libraryFilterQuery) {
                      setShowMobileFilter(false);
                    } else {
                      librarySearchInputRef.current?.focus();
                    }
                  }}
                  className={`flex shrink-0 items-center justify-center bg-transparent transition-transform active:scale-90 ${
                    searchExpanded ? 'h-5 w-5 pm-text-tertiary' : 'h-9 w-9 pm-text-secondary hover:text-[var(--pm-text-primary)]'
                  }`}
                >
                  <Search className="h-4 w-4" />
                </button>
                <input
                  ref={librarySearchInputRef}
                  type="search"
                  aria-label="Filtrar en biblioteca"
                  placeholder="Buscar lista, álbum..."
                  value={libraryFilterQuery}
                  onChange={(e) => setLibraryFilterQuery(e.target.value)}
                  tabIndex={searchExpanded ? 0 : -1}
                  className={`pm-text-btn min-w-0 bg-transparent text-xs pm-text-primary placeholder:pm-text-tertiary focus:outline-none transition-[width,opacity] duration-200 ${
                    searchExpanded ? 'w-full opacity-100' : 'pointer-events-none w-0 opacity-0'
                  }`}
                />
                {searchExpanded && (
                  <button
                    type="button"
                    aria-label="Limpiar filtro"
                    onClick={() => {
                      setLibraryFilterQuery('');
                      setShowMobileFilter(false);
                    }}
                    className="pm-compact-btn flex h-5 w-5 shrink-0 items-center justify-center rounded-full pm-text-tertiary hover:text-[var(--pm-text-primary)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })()}

          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="library-sort-btn"
              aria-label={`Ordenar por ${sortLabel}`}
              onClick={cycleSortBy}
              className="pm-hover pm-compact-btn pm-pressable inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold pm-text-secondary hover:text-[var(--pm-text-primary)]"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>{sortLabel}</span>
            </button>

            <button
              type="button"
              data-testid="library-view-toggle"
              aria-label={viewMode === 'list' ? 'Cambiar a vista en cuadrícula' : 'Cambiar a vista en lista'}
              onClick={toggleViewMode}
              className="pm-hover pm-compact-btn pm-pressable inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold pm-text-secondary hover:text-[var(--pm-text-primary)]"
            >
              {viewMode === 'list' ? (
                <LayoutGrid className="h-3.5 w-3.5" />
              ) : (
                <List className="h-3.5 w-3.5" />
              )}
              <span>{viewMode === 'list' ? 'Cuadrícula' : 'Lista'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Unified Liner Square-Card Collection Grid (Todo & Playlists) */}
      {(libraryCategory === 'Todo' || libraryCategory === 'Playlists') && (
        <section className="space-y-3">
          {libraryCategory === 'Playlists' && (
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold pm-text-primary sm:text-[18px]">
                Tus listas ({totalUnifiedPlaylistCount})
              </h2>
            </div>
          )}
          {libraryCategory === 'Todo' || totalUnifiedPlaylistCount > 0 || showLiveImportCard ? (
            <div
              data-testid="library-liner-grid"
              className={
                viewMode === 'grid'
                  ? 'grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4'
                  : 'grid grid-cols-1 gap-1.5 sm:grid-cols-2 sm:gap-2.5'
              }
            >
              {libraryCategory === 'Todo' && !filterNorm && (
                <>
                  {renderSmartHeroCard({
                    testId: 'library-hero-card-likes',
                    title: 'Canciones que te gustan',
                    subtitle: `${likedTracks.length} ${likedTracks.length === 1 ? 'pista' : 'pistas'}`,
                    coverUrl: '',
                    fallbackGradient:
                      'radial-gradient(circle at 28% 22%, rgba(88, 86, 214, 0.72) 0%, transparent 56%), radial-gradient(circle at 80% 78%, rgba(67, 56, 202, 0.78) 0%, transparent 62%), linear-gradient(145deg, #1b1742 0%, #100e26 52%, #1d1a4c 100%)',
                    icon: <Heart className="h-[76px] w-[76px] fill-current sm:h-[88px] sm:w-[88px]" />,
                    onOpen: () => setLibraryCategory('Me gusta'),
                    onMiddleQueue: () =>
                      usePMusicStore
                        .getState()
                        .addTracksToQueue(likedTracks.map((l) => l.track), 'Me gusta'),
                  })}
                  {renderSmartHeroCard({
                    testId: 'library-hero-card-recent',
                    title: 'Escuchadas recientemente',
                    subtitle: `${playHistory.length} ${playHistory.length === 1 ? 'pista' : 'pistas'}`,
                    coverUrl: '',
                    fallbackGradient:
                      'radial-gradient(circle at 26% 24%, rgba(194, 102, 32, 0.72) 0%, transparent 56%), radial-gradient(circle at 78% 76%, rgba(154, 72, 22, 0.76) 0%, transparent 62%), linear-gradient(145deg, #331908 0%, #1a0d05 52%, #4a230a 100%)',
                    icon: <Clock strokeWidth={2} className="h-[76px] w-[76px] sm:h-[88px] sm:w-[88px]" />,
                    onOpen: () => setLibraryCategory('Historial'),
                    onMiddleQueue: () =>
                      usePMusicStore
                        .getState()
                        .addTracksToQueue(playHistory.map((h) => h.track), 'Historial'),
                  })}
                  {renderSmartHeroCard({
                    testId: 'library-hero-card-offline',
                    title: 'En este dispositivo',
                    subtitle: `${offlineEntries.length} ${offlineEntries.length === 1 ? 'descargada' : 'descargadas'}`,
                    coverUrl: '',
                    fallbackGradient:
                      'radial-gradient(circle at 28% 24%, rgba(34, 138, 132, 0.68) 0%, transparent 56%), radial-gradient(circle at 78% 76%, rgba(22, 102, 98, 0.74) 0%, transparent 62%), linear-gradient(145deg, #0b2b29 0%, #071918 52%, #113e3b 100%)',
                    icon: <Download strokeWidth={2} className="h-[76px] w-[76px] sm:h-[88px] sm:w-[88px]" />,
                    onOpen: () => setLibraryCategory('Descargas'),
                    onMiddleQueue: () => {
                      const dlTracks = offlineEntries
                        .map((e) => offlineTrackMeta[e.trackId])
                        .filter((tr): tr is Track => Boolean(tr?.id));
                      usePMusicStore.getState().addTracksToQueue(dlTracks, 'Descargadas');
                    },
                  })}
                </>
              )}
              {showLiveImportCard && (() => {
                const liveTotal = liveImportActive
                  ? Math.max(1, importProgress!.total)
                  : Math.max(1, importResult?.items.length ?? 1);
                const liveMatched = liveImportActive
                  ? importProgress!.matchedCount
                  : importResult?.items.filter((it) => Boolean(it.match)).length ?? 0;
                const livePct = liveImportActive
                  ? importProgress!.phase === 'resolving_url'
                    ? 6
                    : importProgress!.phase === 'extracting_source'
                      ? 14
                      : Math.max(8, Math.min(99, Math.round((liveMatched / liveTotal) * 100)))
                  : 100;
                const sublineText = liveImportActive
                  ? importProgress!.total > 1
                    ? `${liveMatched} de ${liveTotal} canciones encontradas...`
                    : 'Analizando playlist...'
                  : `Lista para revisar · ${liveMatched} de ${liveTotal}`;

                if (viewMode === 'grid') {
                  return (
                    <article
                      key="lib-importing-live"
                      role="button"
                      tabIndex={0}
                      data-testid="library-importing-playlist-card"
                      onClick={() => setImportModalOpen(true)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setImportModalOpen(true);
                        }
                      }}
                      className="pm-card-lift pm-pressable group relative cursor-pointer"
                    >
                      <div className="pm-theme-cream-surface relative flex aspect-square w-full flex-col justify-end overflow-hidden rounded-[14px] bg-[#161616] p-3.5 shadow-[0_14px_34px_rgba(0,0,0,0.45)]">
                        <div className="space-y-2.5">
                          <div className="tabular-nums flex items-baseline gap-1 leading-none">
                            <span className="text-[28px] font-black tracking-tight pm-text-primary">
                              {liveImportActive && importProgress!.total <= 1 ? '…' : liveMatched}
                            </span>
                            {(!liveImportActive || importProgress!.total > 1) && (
                              <span className="text-[15px] font-bold pm-text-tertiary">
                                / {liveTotal}
                              </span>
                            )}
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--pm-bg-hover)]">
                            <div
                              data-testid="library-importing-progress-bar"
                              className={`h-full rounded-full transition-[width] duration-300 ease-out ${
                                liveImportReady ? 'bg-emerald-400' : 'bg-[var(--pm-accent-primary)]'
                              }`}
                              style={{ width: `${livePct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 px-0.5">
                        <h3 className="truncate text-[13.5px] font-bold leading-snug pm-text-primary">
                          {liveImportTitle}
                        </h3>
                        <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] pm-text-tertiary">
                          <span
                            aria-hidden="true"
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              liveImportReady ? 'bg-emerald-400' : 'bg-[#D4D4D4] animate-pulse'
                            }`}
                          />
                          <span className="truncate">{sublineText}</span>
                        </p>
                      </div>
                    </article>
                  );
                }

                return (
                  <article
                    key="lib-importing-live"
                    role="button"
                    tabIndex={0}
                    data-testid="library-importing-playlist-card"
                    onClick={() => setImportModalOpen(true)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setImportModalOpen(true);
                      }
                    }}
                    className="pm-hover sm:pm-surface-card relative flex cursor-pointer items-center justify-between gap-2.5 rounded-[14px] px-2 py-2 transition-all sm:p-3.5"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="pm-theme-cream-surface relative flex h-12 w-12 shrink-0 flex-col items-center justify-center overflow-hidden rounded-[10px] bg-[#161616] px-1 sm:h-13 sm:w-13">
                        <span className="tabular-nums text-[11px] font-black pm-text-primary">
                          {liveMatched}
                        </span>
                        <div className="mt-1 h-1 w-8 overflow-hidden rounded-full bg-[#2A2A2A]">
                          <div
                            className="h-full rounded-full bg-white"
                            style={{ width: `${livePct}%` }}
                          />
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-[15px] font-bold leading-tight pm-text-primary">
                          {liveImportTitle}
                        </h3>
                        <p className="mt-0.5 truncate text-xs pm-text-tertiary">{sublineText}</p>
                      </div>
                    </div>
                  </article>
                );
              })()}
              {filteredSharedPlaylists.map((sp) => {
                const spApp = playlistAppearances[sp.id];
                const coverInfo = resolvePlaylistCoverInfo(sp, spApp);
                const spDur = formatPlaylistDuration(
                  sp.tracks.reduce((acc, t) => acc + (t.durationSec || 0), 0)
                );
                if (viewMode === 'grid') {
                  return (
                    <article
                      key={`lib-sp-${sp.id}`}
                      data-surface="content"
                      onClick={() => openSharedPlaylistDetail(sp.id)}
                      {...getMiddleClickQueueProps(
                        () => usePMusicStore.getState().addTracksToQueue(sp.tracks, sp.name),
                        { ignoreInteractiveChild: true }
                      )}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openPlaylistContextMenu('shared', sp.id, e.clientX, e.clientY);
                      }}
                      className="pm-card-lift pm-pressable group relative cursor-pointer"
                    >
                      <div className="relative aspect-square w-full overflow-hidden rounded-[14px] bg-white/[0.04] shadow-[0_14px_34px_rgba(0,0,0,0.45)]">
                        <PlaylistCoverArt
                          coverInfo={coverInfo}
                          title={sp.name}
                          artistName={sp.tracks[0]?.artists[0]?.name}
                          variant="card"
                          iconClassName="h-8 w-8"
                        />
                      </div>
                      <div className="mt-2 flex items-start justify-between gap-1 px-0.5">
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-[13.5px] font-bold leading-snug pm-text-primary">
                            {sp.name}
                          </h3>
                          <p className="tabular-nums truncate text-[11.5px] pm-text-tertiary">
                            {sp.kind === 'blend' ? 'Blend' : 'Colab'} · {sp.tracks.length}{' '}
                            {sp.tracks.length === 1 ? 'pista' : 'pistas'}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Opciones de ${sp.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            const r = e.currentTarget.getBoundingClientRect();
                            openPlaylistContextMenu('shared', sp.id, r.right - 260, r.bottom + 8);
                          }}
                          className="pm-hover pm-compact-btn inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full pm-text-tertiary hover:text-white"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </div>
                    </article>
                  );
                }
                return (
                  <article
                    key={`lib-sp-${sp.id}`}
                    data-surface="content"
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      openPlaylistContextMenu('shared', sp.id, e.clientX, e.clientY);
                    }}
                    onClick={() => openSharedPlaylistDetail(sp.id)}
                    {...getMiddleClickQueueProps(
                      () => usePMusicStore.getState().addTracksToQueue(sp.tracks, sp.name),
                      { ignoreInteractiveChild: true }
                    )}
                    className="pm-hover sm:pm-surface-card relative flex cursor-pointer items-center justify-between gap-2.5 rounded-[14px] px-2 py-2 transition-all sm:p-3.5"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[10px] shadow-sm sm:h-13 sm:w-13">
                        <PlaylistCoverArt
                          coverInfo={coverInfo}
                          title={sp.name}
                          artistName={sp.tracks[0]?.artists[0]?.name}
                          variant="list"
                          iconClassName="h-5 w-5"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <h3 className="truncate text-[15px] font-bold leading-tight pm-text-primary">
                            {sp.name}
                          </h3>
                          <span className="shrink-0 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                            {sp.kind === 'blend' ? 'Blend' : 'Colaborativa'}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs pm-text-tertiary">
                          {sp.tracks.length} {sp.tracks.length === 1 ? 'pista' : 'pistas'}
                          {spDur ? ` · ${spDur}` : ''}
                        </p>
                      </div>
                    </div>
                    <div
                      className="flex shrink-0 items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {sp.tracks.length > 0 && (
                        <button
                          type="button"
                          aria-label={`Reproducir ${sp.name}`}
                          onClick={() => void playCollection(sp.tracks, { isPlaylist: true })}
                          className="pm-icon-btn pm-compact-btn pm-pressable flex h-8 w-8 shrink-0 items-center justify-center sm:h-9 sm:w-9"
                        >
                          <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Opciones de ${sp.name}`}
                        onClick={(e) => {
                          const r = e.currentTarget.getBoundingClientRect();
                          openPlaylistContextMenu('shared', sp.id, r.right - 260, r.bottom + 8);
                        }}
                        className="pm-icon-btn pm-compact-btn pm-pressable flex h-8 w-8 items-center justify-center sm:h-9 sm:w-9"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </div>
                  </article>
                );
              })}

              {filteredPlaylists.map((pl) => {
                const plApp = playlistAppearances[pl.id];
                const coverInfo = resolvePlaylistCoverInfo(pl, plApp);
                const plDur = formatPlaylistDuration(
                  pl.tracks.reduce((acc, t) => acc + (t.durationSec || 0), 0)
                );
                const isDropTarget = dragOverPlaylistId === pl.id;
                if (viewMode === 'grid') {
                  return (
                    <article
                      key={pl.id}
                      data-surface="content"
                      data-track-drop-playlist-id={pl.id}
                      data-track-drop-playlist-name={pl.name}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'copy';
                        setDragOverPlaylistId(pl.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverPlaylistId === pl.id) setDragOverPlaylistId(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOverPlaylistId(null);
                        const dropped = readTracksFromDropEvent(e);
                        if (dropped.length > 0) {
                          void addTracksToPlaylistBatch(pl.id, dropped);
                        }
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openPlaylistContextMenu('local', pl.id, e.clientX, e.clientY);
                      }}
                      onClick={() => openLocalPlaylistDetail(pl.id)}
                      {...getMiddleClickQueueProps(
                        () => usePMusicStore.getState().addTracksToQueue(pl.tracks, pl.name),
                        { ignoreInteractiveChild: true }
                      )}
                      className={`pm-card-lift pm-pressable group relative cursor-pointer ${
                        isDropTarget ? 'rounded-[16px] bg-white/[0.08]' : ''
                      }`}
                    >
                      <div className="relative aspect-square w-full overflow-hidden rounded-[14px] bg-white/[0.04] shadow-[0_14px_34px_rgba(0,0,0,0.45)]">
                        <PlaylistCoverArt
                          coverInfo={coverInfo}
                          title={pl.name}
                          artistName={pl.tracks[0]?.artists[0]?.name}
                          variant="card"
                          iconClassName="h-8 w-8"
                        />
                      </div>
                      <div className="mt-2 flex items-start justify-between gap-1 px-0.5">
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-[13.5px] font-bold leading-snug pm-text-primary">
                            {pl.name}
                          </h3>
                          <p className="tabular-nums truncate text-[11.5px] pm-text-tertiary">
                            {pl.tracks.length} {pl.tracks.length === 1 ? 'pista' : 'pistas'}
                            {plDur ? ` · ${plDur}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Opciones de ${pl.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            const r = e.currentTarget.getBoundingClientRect();
                            openPlaylistContextMenu('local', pl.id, r.right - 260, r.bottom + 8);
                          }}
                          className="pm-hover pm-compact-btn inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full pm-text-tertiary hover:text-white"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </div>
                    </article>
                  );
                }
                return (
                  <article
                    key={pl.id}
                    data-surface="content"
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      setDragOverPlaylistId(pl.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverPlaylistId === pl.id) setDragOverPlaylistId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverPlaylistId(null);
                      const dropped = readTracksFromDropEvent(e);
                      if (dropped.length > 0) {
                        void addTracksToPlaylistBatch(pl.id, dropped);
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      openPlaylistContextMenu('local', pl.id, e.clientX, e.clientY);
                    }}
                    onClick={() => openLocalPlaylistDetail(pl.id)}
                    {...getMiddleClickQueueProps(
                      () => usePMusicStore.getState().addTracksToQueue(pl.tracks, pl.name),
                      { ignoreInteractiveChild: true }
                    )}
                    className={`pm-hover sm:pm-surface-card relative flex cursor-pointer items-center justify-between gap-2.5 rounded-[14px] px-2 py-2 transition-all sm:p-3.5 ${
                      isDropTarget
                        ? 'bg-white/[0.11]'
                        : ''
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[10px] shadow-sm sm:h-13 sm:w-13">
                        <PlaylistCoverArt
                          coverInfo={coverInfo}
                          title={pl.name}
                          artistName={pl.tracks[0]?.artists[0]?.name}
                          variant="list"
                          iconClassName="h-5 w-5"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <h3 className="truncate text-[15px] font-bold leading-tight pm-text-primary">
                            {pl.name}
                          </h3>
                          {pl.isCollaborative && (
                            <span className="shrink-0 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                              Colaborativa
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs pm-text-tertiary">
                          {pl.tracks.length} {pl.tracks.length === 1 ? 'pista' : 'pistas'}
                          {plDur ? ` · ${plDur}` : ''}
                        </p>
                      </div>
                    </div>

                    <div
                      className="relative flex shrink-0 items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {pl.tracks.length > 0 && (
                        <button
                          type="button"
                          aria-label={`Reproducir ${pl.name}`}
                          onClick={() => {
                            if (pl.tracks.length > 0) {
                              recordPlaylistPlay(pl);
                              void playCollection(pl.tracks, { isPlaylist: true });
                            }
                          }}
                          className="pm-icon-btn pm-compact-btn pm-pressable flex h-8 w-8 shrink-0 items-center justify-center sm:h-9 sm:w-9"
                        >
                          <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Opciones de ${pl.name}`}
                        onClick={(e) => {
                          const r = e.currentTarget.getBoundingClientRect();
                          openPlaylistContextMenu('local', pl.id, r.right - 260, r.bottom + 8);
                        }}
                        className="pm-icon-btn pm-compact-btn pm-pressable flex h-8 w-8 items-center justify-center sm:h-9 sm:w-9"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="pm-surface-card flex flex-wrap items-center justify-between gap-3 rounded-[16px] p-4">
              <p className="text-xs pm-text-secondary">
                Aún no tienes playlists. Crea una en segundos o importa desde Spotify/YouTube.
              </p>
              <button
                type="button"
                onClick={() => setCreatePlaylistModalOpen(true)}
                className="pm-btn-primary pm-compact-btn pm-pressable inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold"
              >
                <Plus className="h-4 w-4" />
                <span>Crear primera playlist</span>
              </button>
            </div>
          )}
        </section>
      )}

      {/* Albums View Section (filteredFeaturedAlbums — no singles clutter) */}
      {libraryCategory === 'Álbumes' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-bold pm-text-primary sm:text-[18px]">
              Álbumes y EPs ({filteredAlbums.length})
            </h2>
          </div>
          {filteredAlbums.length > 0 ? (
            <div
              data-testid="library-albums-grid"
              className={
                viewMode === 'grid'
                  ? 'grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-4'
                  : 'grid grid-cols-1 gap-1.5 sm:grid-cols-2 sm:gap-2.5'
              }
            >
              {filteredAlbums.map((al) => {
                const albumArtistLabel =
                  al.artists?.map((a) => a.name).filter(Boolean).join(', ') || 'Álbum';
                const primaryArtist = al.artists?.[0];
                return viewMode === 'grid' ? (
                  <article
                    key={`lib-album-${al.id}`}
                    data-surface="content"
                    onMouseEnter={() =>
                      prefetchAlbumDetail(al.id, {
                        title: al.title,
                        artist: albumArtistLabel,
                        thumbnailUrl: al.thumbnailUrl,
                      })
                    }
                    onClick={() =>
                      void openAlbumDetail(al.id, {
                        title: al.title,
                        artist: albumArtistLabel,
                        thumbnailUrl: al.thumbnailUrl,
                      })
                    }
                    className="pm-card-lift pm-pressable group cursor-pointer"
                  >
                    <div className="relative aspect-square w-full overflow-hidden rounded-[16px] bg-white/[0.04] shadow-[0_14px_34px_rgba(0,0,0,0.45)]">
                      <TrackArtwork
                        src={al.thumbnailUrl}
                        alt={al.title}
                        title={al.title}
                        artistName={primaryArtist?.name}
                        artistId={primaryArtist?.id}
                        variant="card"
                        imgClassName="h-full w-full object-cover"
                      />
                    </div>
                    <div className="mt-2 px-0.5">
                      <h3 className="truncate text-[13.5px] font-bold leading-snug pm-text-primary">
                        {al.title}
                      </h3>
                      <p className="truncate text-[11.5px] pm-text-tertiary">
                        {albumArtistLabel}
                      </p>
                    </div>
                  </article>
                ) : (
                  <article
                    key={`lib-album-${al.id}`}
                    data-surface="content"
                    onClick={() =>
                      void openAlbumDetail(al.id, {
                        title: al.title,
                        artist: albumArtistLabel,
                        thumbnailUrl: al.thumbnailUrl,
                      })
                    }
                    className="pm-hover sm:pm-surface-card flex cursor-pointer items-center gap-3 rounded-[14px] px-2 py-2 sm:p-3"
                  >
                    <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[10px]">
                      <TrackArtwork
                        src={al.thumbnailUrl}
                        alt={al.title}
                        title={al.title}
                        artistName={primaryArtist?.name}
                        artistId={primaryArtist?.id}
                        variant="list"
                        imgClassName="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-[14px] font-bold pm-text-primary">{al.title}</h3>
                      <p className="truncate text-xs pm-text-tertiary">{albumArtistLabel}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="pm-tracklist-card flex items-center justify-between gap-3 p-5">
              <div className="flex items-center gap-3">
                <Disc3 className="h-5 w-5 pm-text-tertiary" />
                <p className="text-xs pm-text-secondary">
                  Guarda canciones de tus álbumes favoritos o explora el inicio para verlos aquí.
                </p>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Favorite Artists Section (circular portrait grid in grid mode) */}
      {(libraryCategory === 'Artistas' ||
        (libraryCategory === 'Todo' && filteredArtists.length > 0)) && (
        <section className="space-y-2.5">
          <h2 className="text-[17px] font-bold pm-text-primary sm:text-[18px]">
            Artistas favoritos ({filteredArtists.length})
          </h2>
          {filteredArtists.length > 0 ? (
            viewMode === 'grid' ? (
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                {filteredArtists.map((fa) => (
                  <div
                    key={fa.artistId}
                    data-surface="content"
                    onMouseEnter={() =>
                      prefetchArtistDetail(fa.artistId, {
                        name: fa.artistName,
                        thumbnailUrl: fa.thumbnailUrl,
                      })
                    }
                    onClick={() =>
                      void openArtistDetail(fa.artistId, {
                        name: fa.artistName,
                        thumbnailUrl: fa.thumbnailUrl,
                      })
                    }
                    className="pm-card-lift pm-pressable group relative flex cursor-pointer flex-col items-center text-center"
                  >
                    <div className="relative aspect-square w-full overflow-hidden rounded-full bg-white/[0.05] shadow-[0_12px_28px_rgba(0,0,0,0.45)]">
                      {fa.thumbnailUrl ? (
                        <img
                          src={optimizeArtworkUrl(fa.thumbnailUrl, 'avatar')}
                          alt={fa.artistName}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover object-[50%_20%]"
                        />
                      ) : (
                        <div className="pm-elevated flex h-full w-full items-center justify-center text-lg font-black pm-text-primary">
                          {fa.artistName.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <button
                        type="button"
                        aria-label={`Quitar ${fa.artistName} de favoritos`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void toggleFavoriteArtist({
                            id: fa.artistId,
                            name: fa.artistName,
                            thumbnailUrl: fa.thumbnailUrl,
                          });
                        }}
                        className="pm-compact-btn absolute bottom-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-rose-400 backdrop-blur-md hover:bg-rose-500/25"
                      >
                        <Heart className="h-3.5 w-3.5 fill-current" />
                      </button>
                    </div>
                    <div className="mt-2 w-full truncate text-xs font-bold pm-text-primary">
                      {fa.artistName}
                    </div>
                    <div className="text-[10.5px] pm-text-tertiary">Artista</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                {filteredArtists.map((fa) => (
                  <div
                    key={fa.artistId}
                    data-surface="content"
                    onMouseEnter={() =>
                      prefetchArtistDetail(fa.artistId, {
                        name: fa.artistName,
                        thumbnailUrl: fa.thumbnailUrl,
                      })
                    }
                    onClick={() =>
                      void openArtistDetail(fa.artistId, {
                        name: fa.artistName,
                        thumbnailUrl: fa.thumbnailUrl,
                      })
                    }
                    className="pm-surface-card pm-card-lift pm-pressable flex cursor-pointer items-center justify-between gap-2 rounded-[14px] p-2.5 sm:p-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {fa.thumbnailUrl ? (
                        <img
                          src={optimizeArtworkUrl(fa.thumbnailUrl, 'avatar')}
                          alt={fa.artistName}
                          loading="lazy"
                          decoding="async"
                          className="h-11 w-11 shrink-0 rounded-full object-cover object-[50%_20%]"
                        />
                      ) : (
                        <div className="pm-elevated flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold pm-text-primary">
                          {fa.artistName.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold pm-text-primary">
                          {fa.artistName}
                        </div>
                        <div className="text-[10.5px] pm-text-tertiary">Artista</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Quitar ${fa.artistName} de favoritos`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleFavoriteArtist({
                          id: fa.artistId,
                          name: fa.artistName,
                          thumbnailUrl: fa.thumbnailUrl,
                        });
                      }}
                      className="pm-compact-btn flex h-7 w-7 items-center justify-center rounded-full text-rose-400 hover:bg-rose-500/15"
                    >
                      <Heart className="h-3.5 w-3.5 fill-current" />
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : (
            <p className="text-xs pm-text-tertiary">
              Pulsa «Me gusta» en el perfil de cualquier artista para verlo aquí y en tus mixes.
            </p>
          )}
        </section>
      )}

      {/* Filter matches for Likes, Offline Downloads & History in Todo (no default inline downloads section) */}
      {libraryCategory === 'Todo' && filterNorm.length > 0 && filteredLikes.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-[17px] font-bold pm-text-primary sm:text-[18px]">
            Canciones que te gustan ({filteredLikes.length})
          </h2>
          <div className="pm-tracklist-card">
            <VirtualizedTrackList
              listKey="liked-tracks"
              items={filteredLikes}
              rowHeight={66}
              initialChunk={12}
              overscan={6}
              getKey={(item) => item.trackId}
              renderRow={(item, idx) => (
                <TrackListRow
                  key={item.trackId}
                  track={item.track}
                  index={idx}
                  queueContext={likedQueueContext}
                />
              )}
              className="space-y-0.5"
            />
          </div>
        </section>
      )}

      {libraryCategory === 'Todo' && filterNorm.length > 0 && resolvedOfflineItems.length > 0 && (
        <section data-testid="library-downloads-section" className="space-y-2.5">
          <h2 className="text-[17px] font-bold pm-text-primary sm:text-[18px]">
            En este dispositivo ({resolvedOfflineItems.length})
          </h2>
          <div className="pm-tracklist-card space-y-0.5">
            {resolvedOfflineItems.map((item) => renderOfflineRow(item))}
          </div>
        </section>
      )}

      {libraryCategory === 'Todo' && filterNorm.length > 0 && playHistory.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-[17px] font-bold pm-text-primary sm:text-[18px]">
            Historial reciente ({playHistory.length})
          </h2>
          <div className="pm-tracklist-card space-y-0.5">
            {playHistory.slice(0, 20).map((h, idx) => (
              <TrackListRow key={h.id} track={h.track} index={idx} />
            ))}
          </div>
        </section>
      )}
      {/* Mobile Bottom-Right Viewport-Fixed Standalone Squircle (+) FAB well above mini-player */}
      {typeof document !== 'undefined' &&
        activeTab === 'Biblioteca' &&
        !activeDetailView &&
        !nowPlayingOpen &&
        !createPlaylistModalOpen &&
        !spotlightOpen &&
        !mobileHubOpen &&
        createPortal(
          <button
            type="button"
            data-testid="library-mobile-fab-create"
            aria-label="Crear nueva lista"
            onClick={() => setCreatePlaylistModalOpen(true)}
            className={`pm-accent-pill pm-pressable fixed right-5 z-[42] flex h-[60px] w-[60px] items-center justify-center rounded-[20px] shadow-[0_14px_34px_rgba(0,0,0,0.55)] transition-[bottom,transform] duration-300 active:scale-90 md:hidden ${
              currentTrack
                ? 'bottom-[calc(9.75rem+max(0.5rem,var(--pm-safe-bottom,env(safe-area-inset-bottom))))]'
                : 'bottom-[calc(5.2rem+max(0.5rem,var(--pm-safe-bottom,env(safe-area-inset-bottom))))]'
            }`}
          >
            <Plus className="h-7 w-7" strokeWidth={2.75} />
          </button>,
          document.body
        )}
    </div>
  );
});
LibraryScreen.displayName = 'LibraryScreen';
