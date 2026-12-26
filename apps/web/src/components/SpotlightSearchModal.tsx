import React, { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Disc3,
  Headphones,
  Loader2,
  MoreVertical,
  Play,
  Search,
  User,
  X,
} from 'lucide-react';
import { formatDurationSec } from '@pmusic/core';
import { useShallow } from 'zustand/react/shallow';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { formatCompactArtistListeners } from '../utils/artist-listeners.ts';
import { optimizeArtworkUrl } from '../utils/image-opt.ts';
import { buildSearchHomeRecommendations } from '../utils/instant-search.ts';
import { useRotatingSearchPlaceholder } from '../utils/search-placeholders.ts';
import { ArtistLinks } from './ArtistLinks.tsx';

export const SpotlightSearchModal: React.FC = React.memo(() => {
  const spotlightOpen = usePMusicStore((s) => s.spotlightOpen);
  if (!spotlightOpen) return null;
  return <SpotlightSearchModalInner />;
});
SpotlightSearchModal.displayName = 'SpotlightSearchModal';

const SpotlightSearchModalInner: React.FC = () => {
  const {
    spotlightOpen,
    setSpotlightOpen,
    searchQuery,
    isSearching,
    searchResults,
    bestResult,
    recentSearches,
    recentSearchItems,
    seedArtists,
    artistHeroMetaById,
    likedTracks,
    playHistory,
    playlists,
    favoriteArtists,
    homeShelves,
    affinityProfile,
    setSearchQuery,
    submitSearch,
    setActiveTab,
    playTrack,
    prefetchTrackStream,
    cancelPrefetchTrackStream,
    openArtistDetail,
    openAlbumDetail,
    prefetchArtistDetail,
    openTrackMenu,
    addRecentSearchTrack,
    addRecentSearchArtist,
    removeRecentSearchItem,
    clearRecentSearchItems,
  } = usePMusicStore(
    useShallow((s) => ({
      spotlightOpen: s.spotlightOpen,
      setSpotlightOpen: s.setSpotlightOpen,
      searchQuery: s.searchQuery,
      isSearching: s.isSearching,
      searchResults: s.searchResults,
      bestResult: s.bestResult,
      recentSearches: s.recentSearches,
      recentSearchItems: s.recentSearchItems,
      seedArtists: s.seedArtists,
      artistHeroMetaById: s.artistHeroMetaById,
      likedTracks: s.likedTracks,
      playHistory: s.playHistory,
      playlists: s.playlists,
      favoriteArtists: s.favoriteArtists,
      homeShelves: s.homeShelves,
      affinityProfile: s.affinityProfile,
      setSearchQuery: s.setSearchQuery,
      submitSearch: s.submitSearch,
      setActiveTab: s.setActiveTab,
      playTrack: s.playTrack,
      prefetchTrackStream: s.prefetchTrackStream,
      cancelPrefetchTrackStream: s.cancelPrefetchTrackStream,
      openArtistDetail: s.openArtistDetail,
      openAlbumDetail: s.openAlbumDetail,
      prefetchArtistDetail: s.prefetchArtistDetail,
      openTrackMenu: s.openTrackMenu,
      addRecentSearchTrack: s.addRecentSearchTrack,
      addRecentSearchArtist: s.addRecentSearchArtist,
      removeRecentSearchItem: s.removeRecentSearchItem,
      clearRecentSearchItems: s.clearRecentSearchItems,
    }))
  );

  const trimmedQuery = searchQuery.trim();
  const hasQuery = trimmedQuery.length > 0;
  const [spotlightFilter, setSpotlightFilter] = useState<'all' | 'songs' | 'artists' | 'albums'>('all');

  const spotBestArtistId = bestResult?.kind === 'artist' ? bestResult.item.id : null;
  const spotBestArtistName = bestResult?.kind === 'artist' ? bestResult.item.name : undefined;
  const spotBestArtistThumb = bestResult?.kind === 'artist' ? bestResult.item.thumbnailUrl : undefined;

  useEffect(() => {
    if (!spotlightOpen || !hasQuery || !spotBestArtistId) return;
    prefetchArtistDetail(spotBestArtistId, {
      name: spotBestArtistName,
      thumbnailUrl: spotBestArtistThumb,
    });
  }, [spotlightOpen, hasQuery, spotBestArtistId, spotBestArtistName, spotBestArtistThumb, prefetchArtistDetail]);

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

  const recentTrackIdSet = useMemo(
    () =>
      new Set(
        recentSearchItems
          .filter((i): i is typeof i & { kind: 'track' } => i.kind === 'track')
          .map((i) => i.track.id)
      ),
    [recentSearchItems]
  );
  const { recommendedTracks, recommendedArtists } = useMemo(() => {
    if (hasQuery) {
      return { recommendedTracks: [], recommendedArtists: [] };
    }
    return buildSearchHomeRecommendations({
      likedTracks,
      playHistory,
      playlists,
      recentSearchItems,
      recentSearches,
      favoriteArtists,
      homeShelves,
      affinityProfile,
    });
  }, [
    hasQuery,
    likedTracks,
    playHistory,
    playlists,
    recentSearchItems,
    recentSearches,
    favoriteArtists,
    homeShelves,
    affinityProfile,
  ]);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const [inputValue, setInputValue] = useState(searchQuery);
  const [activeNavIdx, setActiveNavIdx] = useState<number>(-1);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sbSearchPlaceholder = useRotatingSearchPlaceholder({ paused: Boolean(inputValue) });

  const visibleSongs = useMemo(
    () =>
      spotlightFilter === 'all' || spotlightFilter === 'songs'
        ? searchResults.songs.slice(0, spotlightFilter === 'songs' ? 10 : 6)
        : [],
    [searchResults.songs, spotlightFilter]
  );
  const visibleArtists = useMemo(
    () =>
      spotlightFilter === 'all' || spotlightFilter === 'artists'
        ? searchResults.artists.slice(0, spotlightFilter === 'artists' ? 6 : 3)
        : [],
    [searchResults.artists, spotlightFilter]
  );
  const visibleAlbums = useMemo(
    () =>
      spotlightFilter === 'all' || spotlightFilter === 'albums'
        ? searchResults.albums.slice(0, spotlightFilter === 'albums' ? 6 : 3)
        : [],
    [searchResults.albums, spotlightFilter]
  );

  const navActions = useMemo(() => {
    if (!hasQuery) return [] as Array<{ key: string; run: () => void }>;
    const list: Array<{ key: string; run: () => void }> = [];
    for (const t of visibleSongs) {
      list.push({
        key: `song:${t.id}`,
        run: () => {
          addRecentSearchTrack(t);
          setSpotlightOpen(false);
          void playTrack(t, [t]);
        },
      });
    }
    for (const ar of visibleArtists) {
      list.push({
        key: `artist:${ar.id}`,
        run: () => {
          addRecentSearchArtist({
            id: ar.id,
            name: ar.name,
            thumbnailUrl: ar.thumbnailUrl,
          });
          setSpotlightOpen(false);
          void openArtistDetail(ar.id, {
            name: ar.name,
            thumbnailUrl: ar.thumbnailUrl,
          });
        },
      });
    }
    for (const al of visibleAlbums) {
      list.push({
        key: `album:${al.id}`,
        run: () => {
          setSpotlightOpen(false);
          void openAlbumDetail(al.id, {
            title: al.title,
            artist: al.artists?.[0]?.name,
          });
        },
      });
    }
    return list;
  }, [
    hasQuery,
    visibleSongs,
    visibleArtists,
    visibleAlbums,
    addRecentSearchTrack,
    addRecentSearchArtist,
    setSpotlightOpen,
    playTrack,
    openArtistDetail,
    openAlbumDetail,
  ]);

  useEffect(() => {
    setActiveNavIdx(-1);
  }, [trimmedQuery, spotlightFilter]);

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

  useEffect(() => {
    if (!spotlightOpen) return;
    setInputValue(usePMusicStore.getState().searchQuery);
    setActiveNavIdx(-1);
    const id = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 20);
    return () => clearTimeout(id);
  }, [spotlightOpen]);

  const handleInputChange = (nextVal: string) => {
    setInputValue(nextVal);
    setActiveNavIdx(-1);
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (!nextVal.trim()) {
      setSpotlightFilter('all');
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

  const activeNavKey = activeNavIdx >= 0 ? navActions[activeNavIdx]?.key : undefined;
  const hasVisibleFilteredResults =
    (spotlightFilter === 'all' && Boolean(bestResult)) ||
    visibleSongs.length > 0 ||
    visibleArtists.length > 0 ||
    visibleAlbums.length > 0;

  if (!spotlightOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Búsqueda rápida Spotlight"
      data-testid="spotlight-search-modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          setSpotlightOpen(false);
        }
      }}
      className="pm-spotlight-backdrop fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-3 pt-[max(0.85rem,var(--pm-safe-top,env(safe-area-inset-top)))] pb-[calc(0.75rem+var(--pm-keyboard-inset,0px))] sm:px-4 sm:pt-[8vh]"
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="pm-modal-pop w-full max-w-[620px]"
      >
        {/* Floating Search Bar */}
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            if (activeNavIdx >= 0 && navActions[activeNavIdx]) {
              navActions[activeNavIdx]!.run();
              return;
            }
            if (typingTimerRef.current) {
              clearTimeout(typingTimerRef.current);
              typingTimerRef.current = null;
            }
            void submitSearch(inputValue);
            setSpotlightOpen(false);
            setActiveTab('Buscar');
          }}
          className="flex items-center gap-3 rounded-[14px] bg-[#1C1C1C] px-4 py-2.5 shadow-[0_20px_54px_rgba(0,0,0,0.75)] focus-within:bg-[#242424]"
        >
          <Search className="h-4 w-4 shrink-0 pm-text-tertiary" />
          <input
            ref={inputRef}
            type="search"
            role="searchbox"
            aria-label="Buscar canciones, artistas o álbumes"
            placeholder={sbSearchPlaceholder}
            value={inputValue}
            onChange={(e) => handleInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setSpotlightOpen(false);
                return;
              }
              if (!hasQuery || navActions.length === 0) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveNavIdx((prev) => (prev + 1 >= navActions.length ? 0 : prev + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveNavIdx((prev) => (prev <= 0 ? navActions.length - 1 : prev - 1));
              }
            }}
            className="pm-input-frameless flex-1 bg-transparent text-[14px] font-medium pm-text-primary placeholder:text-[var(--pm-text-tertiary)] focus:outline-none"
          />
          {isSearching && (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin pm-text-secondary" />
          )}
          {inputValue.trim().length > 0 && (
            <button
              type="button"
              aria-label="Limpiar búsqueda"
              onClick={() => {
                if (typingTimerRef.current) {
                  clearTimeout(typingTimerRef.current);
                  typingTimerRef.current = null;
                }
                setInputValue('');
                setSpotlightFilter('all');
                void setSearchQuery('', true);
                inputRef.current?.focus();
              }}
              className="pm-text-tertiary pm-hover pm-compact-btn flex h-7 w-7 items-center justify-center rounded-full"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </form>

        {/* Floating Dropdown Card */}
        <div
          data-testid="spotlight-search-panel"
          className="mt-2 max-h-[calc(var(--pm-vvh,100dvh)-6.5rem)] overflow-y-auto rounded-[16px] bg-[#141414] p-2 pm-text-primary shadow-[0_24px_64px_rgba(0,0,0,0.85)] pm-no-scrollbar sm:max-h-[68vh]"
        >
          {!hasQuery ? (
            <div>
              <div className="flex items-center justify-between px-3 py-2">
                <span className="text-xs font-medium pm-text-tertiary">
                  Búsquedas recientes
                </span>
                {recentSearchItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => clearRecentSearchItems()}
                    className="pm-text-secondary pm-hover rounded-md px-2 py-1 text-xs font-medium"
                  >
                    Borrar
                  </button>
                )}
              </div>

              {recentSearchItems.length > 0 ? (
                <div role="list" className="space-y-0.5">
                  {recentSearchItems.map((item) => {
                    if (item.kind === 'artist') {
                      return (
                        <div
                          key={item.id}
                          role="listitem"
                          className="pm-hover group flex h-14 items-center gap-2 rounded-[10px] px-2 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              addRecentSearchArtist({
                                id: item.artistId,
                                name: item.name,
                                thumbnailUrl: item.thumbnailUrl,
                              });
                              setSpotlightOpen(false);
                              void openArtistDetail(item.artistId, {
                                name: item.name,
                                thumbnailUrl: item.thumbnailUrl,
                              });
                            }}
                            className="flex min-w-0 flex-1 items-center gap-3 text-left"
                          >
                            <img
                              src={item.thumbnailUrl}
                              alt={item.name}
                              className="h-10 w-10 shrink-0 rounded-full object-cover shadow-sm"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[14px] font-semibold pm-text-primary">
                                {item.name}
                              </div>
                              <div className="truncate text-xs pm-text-tertiary">
                                Artistas
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            aria-label={`Quitar ${item.name} de recientes`}
                            onClick={() => removeRecentSearchItem(item.id)}
                            className="pm-text-tertiary pm-hover flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    }

                    const t = item.track;
                    return (
                      <div
                        key={item.id}
                        role="listitem"
                        onMouseEnter={() => prefetchTrackStream(t)}
                        onMouseLeave={() => cancelPrefetchTrackStream(t.id)}
                        onFocus={() => prefetchTrackStream(t)}
                        className="pm-hover group flex h-14 items-center gap-2 rounded-[10px] px-2 transition-colors"
                      >
                        <button
                          type="button"
                          aria-label={`Reproducir ${t.title}`}
                          onClick={() => {
                            addRecentSearchTrack(t);
                            setSpotlightOpen(false);
                            void playTrack(t);
                          }}
                          className="relative h-10 w-10 shrink-0 overflow-hidden rounded-[7px]"
                        >
                          <img
                            src={t.thumbnailUrl}
                            alt={t.title}
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                            <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current text-white" />
                          </span>
                        </button>

                        <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 leading-tight">
                          <button
                            type="button"
                            onClick={() => {
                              addRecentSearchTrack(t);
                              setSpotlightOpen(false);
                              void playTrack(t);
                            }}
                            className="pm-text-btn block max-w-full truncate text-left text-[14px] font-semibold leading-[1.2] pm-text-primary hover:underline"
                          >
                            {t.title}
                          </button>
                          <div className="flex items-center gap-1.5 truncate text-xs leading-[1.2] pm-text-tertiary">
                            {t.isExplicit && (
                              <span
                                aria-label="Explícita"
                                className="inline-flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[3px] bg-[var(--pm-text-secondary)]/20 text-[9px] font-extrabold leading-none pm-text-secondary"
                              >
                                E
                              </span>
                            )}
                            <ArtistLinks
                              artists={t.artists}
                              disableOnMobile
                              onBeforeNavigate={() => setSpotlightOpen(false)}
                            />
                          </div>
                        </div>

                        <span className="tabular-nums hidden pr-1 text-xs pm-text-tertiary sm:inline">
                          {formatDurationSec(t.durationSec)}
                        </span>

                        <button
                          type="button"
                          aria-label={`Más opciones para ${t.title}`}
                          onClick={(e) => {
                            const r = e.currentTarget.getBoundingClientRect();
                            openTrackMenu(t, r.left - 210, r.bottom + 6);
                          }}
                          className="pm-text-tertiary pm-hover pm-compact-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          aria-label={`Quitar ${t.title} de recientes`}
                          onClick={() => removeRecentSearchItem(item.id)}
                          className="pm-text-tertiary pm-hover pm-compact-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-4 px-3 py-5 text-center">
                  <p className="text-xs pm-text-tertiary">
                    Busca canciones, artistas o álbumes al instante
                  </p>
                  {recentSearches.length > 0 && (
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      {recentSearches.slice(0, 6).map((rec) => (
                        <button
                          key={rec}
                          type="button"
                          onClick={() => void setSearchQuery(rec, true)}
                          className="pm-elevated rounded-full border pm-border px-3 py-1 text-xs font-medium pm-text-secondary hover:pm-text-primary"
                        >
                          {rec}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {seedArtists.slice(0, 6).map((seed) => (
                      <button
                        key={seed.artistKey}
                        type="button"
                        onClick={() => void setSearchQuery(seed.displayName, true)}
                        className="pm-btn-secondary rounded-full px-3 py-1 text-xs font-medium"
                      >
                        {seed.displayName}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(recommendedArtists.length > 0 || recommendedTracks.length > 0) && (
                <div
                  data-testid="spotlight-recommended-section"
                  className="mt-2 border-t pm-border pt-2.5"
                >
                  <div className="flex items-center gap-1.5 px-3 pb-2 text-xs font-medium pm-text-tertiary">
                    <Compass className="h-3.5 w-3.5 text-white/75" />
                    <span>Recomendado para ti</span>
                  </div>

                  {recommendedArtists.length > 0 && (
                    <div className="flex flex-nowrap gap-1.5 overflow-x-auto px-2 pb-2 pm-no-scrollbar">
                      {recommendedArtists.slice(0, 6).map((ar) => (
                        <button
                          key={`rec-ar-${ar.id}-${ar.name}`}
                          type="button"
                          onClick={() => {
                            addRecentSearchArtist({
                              id: ar.id,
                              name: ar.name,
                              thumbnailUrl: ar.thumbnailUrl,
                            });
                            setSpotlightOpen(false);
                            void openArtistDetail(ar.id, {
                              name: ar.name,
                              thumbnailUrl: ar.thumbnailUrl,
                            });
                          }}
                          className="pm-elevated pm-hover inline-flex shrink-0 items-center gap-2 rounded-full border pm-border py-1 pl-1 pr-3 text-xs font-semibold pm-text-primary"
                        >
                          {ar.thumbnailUrl ? (
                            <img
                              src={ar.thumbnailUrl}
                              alt={ar.name}
                              className="h-6 w-6 rounded-full object-cover"
                            />
                          ) : (
                            <User className="ml-1 h-4 w-4 pm-text-tertiary" />
                          )}
                          <span className="max-w-[110px] truncate">{ar.name}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {recommendedTracks.length > 0 && (
                    <div role="list" className="space-y-0.5">
                      {recommendedTracks.slice(0, 5).map((t) => (
                        <div
                          key={`rec-tr-${t.id}`}
                          role="listitem"
                          onMouseEnter={() => prefetchTrackStream(t)}
                          onMouseLeave={() => cancelPrefetchTrackStream(t.id)}
                          onFocus={() => prefetchTrackStream(t)}
                          className="pm-hover group flex h-13 items-center gap-2 rounded-[10px] px-2 transition-colors"
                        >
                          <button
                            type="button"
                            aria-label={`Reproducir ${t.title}`}
                            onClick={() => {
                              addRecentSearchTrack(t);
                              setSpotlightOpen(false);
                              void playTrack(t, recommendedTracks);
                            }}
                            className="relative h-9 w-9 shrink-0 overflow-hidden rounded-[7px]"
                          >
                            <img
                              src={t.thumbnailUrl}
                              alt={t.title}
                              className="h-full w-full object-cover"
                            />
                            <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                              <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current text-white" />
                            </span>
                          </button>
                          <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 leading-tight">
                            <button
                              type="button"
                              onClick={() => {
                                addRecentSearchTrack(t);
                                setSpotlightOpen(false);
                                void playTrack(t, recommendedTracks);
                              }}
                              className="pm-text-btn block max-w-full truncate text-left text-[13.5px] font-semibold leading-[1.2] pm-text-primary hover:underline"
                            >
                              {t.title}
                            </button>
                            <div className="truncate text-xs leading-[1.2] pm-text-tertiary">
                              <ArtistLinks
                                artists={t.artists}
                                disableOnMobile
                                onBeforeNavigate={() => setSpotlightOpen(false)}
                              />
                            </div>
                          </div>
                          <span className="tabular-nums hidden pr-1 text-xs pm-text-tertiary sm:inline">
                            {formatDurationSec(t.durationSec)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 p-1">
              {/* Quick Category Filter Chips */}
              <div
                data-testid="spotlight-filter-tabs"
                className="flex flex-wrap items-center gap-1.5 px-1.5 pb-0.5"
              >
                {(
                  [
                    { id: 'all', label: 'Todo', count: 0 },
                    { id: 'songs', label: 'Canciones', count: searchResults.songs.length },
                    { id: 'artists', label: 'Artistas', count: searchResults.artists.length },
                    { id: 'albums', label: 'Álbumes', count: searchResults.albums.length },
                  ] as const
                ).map((chip) => {
                  const active = spotlightFilter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setSpotlightFilter(chip.id)}
                      className={`pm-compact-btn inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                        active
                          ? 'bg-white text-[#08080A]'
                          : 'bg-white/[0.06] pm-text-secondary hover:bg-white/[0.12] hover:pm-text-primary'
                      }`}
                    >
                      <span>{chip.label}</span>
                      {chip.count > 0 && (
                        <span className={`tabular-nums text-[10px] ${active ? 'opacity-65' : 'opacity-55'}`}>
                          {chip.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {spotlightFilter === 'all' && bestResult && (
                <div>
                  <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wide pm-text-tertiary">
                    MEJOR RESULTADO
                  </div>
                  {bestResult.kind === 'artist' ? (
                    <div
                      data-testid="best-result-card"
                      data-surface="content"
                      role="button"
                      tabIndex={0}
                      onMouseEnter={() =>
                        prefetchArtistDetail(bestResult.item.id, {
                          name: bestResult.item.name,
                          thumbnailUrl: bestResult.item.thumbnailUrl,
                        })
                      }
                      onClick={() => {
                        addRecentSearchArtist({
                          id: bestResult.item.id,
                          name: bestResult.item.name,
                          thumbnailUrl: bestResult.item.thumbnailUrl,
                        });
                        setSpotlightOpen(false);
                        void openArtistDetail(bestResult.item.id, {
                          name: bestResult.item.name,
                          thumbnailUrl: bestResult.item.thumbnailUrl,
                        });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          addRecentSearchArtist({
                            id: bestResult.item.id,
                            name: bestResult.item.name,
                            thumbnailUrl: bestResult.item.thumbnailUrl,
                          });
                          setSpotlightOpen(false);
                          void openArtistDetail(bestResult.item.id, {
                            name: bestResult.item.name,
                            thumbnailUrl: bestResult.item.thumbnailUrl,
                          });
                        }
                      }}
                      className="pm-artist-banner-card group relative flex min-h-[124px] cursor-pointer flex-col justify-end overflow-hidden rounded-[14px] p-4 transition-transform duration-150"
                    >
                      {(bestArtistHeroMeta?.bannerUrl || bestResult.item.thumbnailUrl) && (
                        <img
                          data-testid="spotlight-best-artist-banner"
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
                        className="pointer-events-none absolute -inset-[1px] bg-gradient-to-t from-black/95 via-black/45 to-black/10"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -inset-[1px] bg-gradient-to-r from-black/80 via-black/25 to-transparent"
                      />
                      <div className="relative z-10 mt-6 flex items-end justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div
                            data-testid="spotlight-best-artist-name"
                            className="break-words text-[20px] font-black leading-[1.08] tracking-tight text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)] sm:text-[23px]"
                          >
                            {bestResult.item.name}
                          </div>
                          {bestArtistCompactListeners ? (
                            <div
                              data-testid="spotlight-artist-listeners-badge"
                              title={bestArtistRawListeners ?? bestArtistCompactListeners}
                              aria-label={bestArtistRawListeners ?? bestArtistCompactListeners}
                              className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-white/85 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]"
                            >
                              <Headphones className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>{bestArtistCompactListeners}</span>
                            </div>
                          ) : (
                            <div className="mt-1 text-xs font-medium text-white/80 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
                              Perfil oficial
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const song =
                              bestArtistHeroMeta?.topSong ??
                              searchResults.songs.find((s) =>
                                s.artists.some((a) => a.name.toLowerCase() === bestResult.item.name.toLowerCase())
                              ) ??
                              searchResults.songs[0];
                            if (song) {
                              addRecentSearchTrack(song);
                              setSpotlightOpen(false);
                              void playTrack(song, [song]);
                            }
                          }}
                          className="pm-btn-primary pm-compact-btn pm-pressable flex h-10 w-10 shrink-0 items-center justify-center rounded-full shadow-xl hover:scale-105"
                          aria-label={`Reproducir ${bestResult.item.name}`}
                        >
                          <Play className="h-4 w-4 translate-x-[1px] fill-current" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    bestResult.kind === 'song' && (
                      <div
                        data-testid="best-result-card"
                        data-surface="content"
                        onMouseEnter={() => prefetchTrackStream(bestResult.item)}
                        onMouseLeave={() => cancelPrefetchTrackStream(bestResult.item.id)}
                        className="flex items-center justify-between gap-3 rounded-[12px] bg-[#181818] px-3 py-2.5 transition-colors hover:bg-[#222222]"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              addRecentSearchTrack(bestResult.item);
                              setSpotlightOpen(false);
                              void playTrack(bestResult.item, [bestResult.item]);
                            }}
                            className="shrink-0"
                          >
                            <img
                              src={bestResult.item.thumbnailUrl}
                              alt={bestResult.item.title}
                              className="h-11 w-11 rounded-[8px] object-cover"
                            />
                          </button>
                          <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 leading-tight">
                            <button
                              type="button"
                              onClick={() => {
                                addRecentSearchTrack(bestResult.item);
                                setSpotlightOpen(false);
                                void playTrack(bestResult.item, [bestResult.item]);
                              }}
                              className="pm-text-btn block max-w-full truncate text-left text-[14px] font-bold leading-[1.2] pm-text-primary hover:underline"
                            >
                              {bestResult.item.title}
                            </button>
                            <div className="truncate text-xs leading-[1.2] pm-text-secondary">
                              Canción ·{' '}
                              <ArtistLinks
                                artists={bestResult.item.artists}
                                onBeforeNavigate={() => setSpotlightOpen(false)}
                              />
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Reproducir ${bestResult.item.title}`}
                          onClick={() => {
                            addRecentSearchTrack(bestResult.item);
                            setSpotlightOpen(false);
                            void playTrack(bestResult.item, [bestResult.item]);
                          }}
                          className="pm-btn-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:scale-105"
                        >
                          <Play className="h-4 w-4 translate-x-[1px] fill-current" />
                        </button>
                      </div>
                    )
                  )}
                </div>
              )}

              {(spotlightFilter === 'all' || spotlightFilter === 'songs') &&
                searchResults.songs.length > 0 && (
                <div>
                  <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wide pm-text-tertiary">
                    CANCIONES
                  </div>
                  <div role="list" className="space-y-0.5">
                    {searchResults.songs
                      .slice(0, spotlightFilter === 'songs' ? 10 : 6)
                      .map((t) => (
                      <div
                        key={t.id}
                        role="listitem"
                        onMouseEnter={() => prefetchTrackStream(t)}
                        onMouseLeave={() => cancelPrefetchTrackStream(t.id)}
                        onFocus={() => prefetchTrackStream(t)}
                        onClick={() => {
                          addRecentSearchTrack(t);
                          setSpotlightOpen(false);
                          void playTrack(t, [t]);
                        }}
                        className={`pm-hover group flex h-14 cursor-pointer items-center gap-2.5 rounded-[10px] px-2 transition-colors ${
                          activeNavKey === `song:${t.id}` ? 'bg-white/[0.1]' : ''
                        }`}
                      >
                        <button
                          type="button"
                          aria-label={`Reproducir ${t.title}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            addRecentSearchTrack(t);
                            setSpotlightOpen(false);
                            void playTrack(t, [t]);
                          }}
                          className="pm-compact-btn relative h-10 w-10 shrink-0 overflow-hidden rounded-[7px]"
                        >
                          <img
                            src={t.thumbnailUrl}
                            alt={t.title}
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                            <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current text-white" />
                          </span>
                        </button>

                        <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 leading-tight">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                addRecentSearchTrack(t);
                                setSpotlightOpen(false);
                                void playTrack(t, [t]);
                              }}
                              className="pm-text-btn block max-w-full truncate text-left text-[14px] font-semibold leading-[1.2] pm-text-primary hover:underline"
                            >
                              {t.title}
                            </button>
                            {recentTrackIdSet.has(t.id) && (
                              <span className="shrink-0 rounded-full bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider pm-text-tertiary">
                                Buscado
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 truncate text-xs leading-[1.2] pm-text-tertiary">
                            {t.isExplicit && (
                              <span
                                aria-label="Explícita"
                                className="inline-flex h-[14px] w-[14px] shrink-0 items-center justify-center rounded-[3px] bg-[var(--pm-text-secondary)]/20 text-[9px] font-extrabold leading-none pm-text-secondary"
                              >
                                E
                              </span>
                            )}
                            <ArtistLinks
                              artists={t.artists}
                              disableOnMobile
                              onBeforeNavigate={() => setSpotlightOpen(false)}
                            />
                          </div>
                        </div>

                        <span className="tabular-nums hidden pr-1 text-xs pm-text-tertiary sm:inline">
                          {formatDurationSec(t.durationSec)}
                        </span>
                        <button
                          type="button"
                          aria-label={`Más opciones para ${t.title}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            const r = e.currentTarget.getBoundingClientRect();
                            openTrackMenu(t, r.left - 210, r.bottom + 6);
                          }}
                          className="pm-text-tertiary pm-hover pm-compact-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(spotlightFilter === 'all' || spotlightFilter === 'artists') &&
                searchResults.artists.length > 0 && (
                <div>
                  <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wide pm-text-tertiary">
                    ARTISTAS
                  </div>
                  <div role="list" className="space-y-0.5">
                    {searchResults.artists
                      .slice(0, spotlightFilter === 'artists' ? 6 : 3)
                      .map((ar) => (
                      <button
                        key={ar.id}
                        type="button"
                        onMouseEnter={() =>
                          prefetchArtistDetail(ar.id, {
                            name: ar.name,
                            thumbnailUrl: ar.thumbnailUrl,
                          })
                        }
                        onFocus={() =>
                          prefetchArtistDetail(ar.id, {
                            name: ar.name,
                            thumbnailUrl: ar.thumbnailUrl,
                          })
                        }
                        onClick={() => {
                          addRecentSearchArtist({
                            id: ar.id,
                            name: ar.name,
                            thumbnailUrl: ar.thumbnailUrl,
                          });
                          setSpotlightOpen(false);
                          void openArtistDetail(ar.id, {
                            name: ar.name,
                            thumbnailUrl: ar.thumbnailUrl,
                          });
                        }}
                        className={`pm-hover flex h-13 w-full items-center gap-3 rounded-[10px] px-2 text-left transition-colors ${
                          activeNavKey === `artist:${ar.id}` ? 'bg-white/[0.1]' : ''
                        }`}
                      >
                        <img
                          src={ar.thumbnailUrl}
                          alt={ar.name}
                          className="h-9 w-9 shrink-0 rounded-full object-cover"
                        />
                        <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 leading-tight">
                          <div className="truncate text-[13.5px] font-semibold pm-text-primary">
                            {ar.name}
                          </div>
                          <div className="truncate text-xs pm-text-tertiary">
                            Artista
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(spotlightFilter === 'all' || spotlightFilter === 'albums') &&
                searchResults.albums.length > 0 && (
                <div>
                  <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wide pm-text-tertiary">
                    ÁLBUMES
                  </div>
                  <div role="list" className="space-y-0.5">
                    {searchResults.albums
                      .slice(0, spotlightFilter === 'albums' ? 6 : 3)
                      .map((al) => {
                        const albumArtistLabel = al.artists?.map((a) => a.name).filter(Boolean).join(', ');
                        return (
                          <button
                            key={al.id}
                            type="button"
                            onClick={() => {
                              setSpotlightOpen(false);
                              void openAlbumDetail(al.id, {
                                title: al.title,
                                artist: al.artists?.[0]?.name,
                              });
                            }}
                            className={`pm-hover flex h-13 w-full items-center gap-3 rounded-[10px] px-2 text-left transition-colors ${
                              activeNavKey === `album:${al.id}` ? 'bg-white/[0.1]' : ''
                            }`}
                          >
                            <img
                              src={al.thumbnailUrl}
                              alt={al.title}
                              className="h-9 w-9 shrink-0 rounded-[7px] object-cover"
                            />
                            <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 leading-tight">
                              <div className="truncate text-[13.5px] font-semibold pm-text-primary">
                                {al.title}
                              </div>
                              <div className="truncate text-xs pm-text-tertiary">
                                Álbum{albumArtistLabel ? ` · ${albumArtistLabel}` : ''}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

              {isSearching &&
                searchResults.songs.length === 0 &&
                searchResults.artists.length === 0 &&
                !bestResult && (
                  <div className="flex items-center justify-center gap-2 py-8 text-xs font-medium pm-text-tertiary">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Buscando en el catálogo…</span>
                  </div>
                )}

              {!isSearching && !hasVisibleFilteredResults && (
                <div
                  data-testid="spotlight-empty-results"
                  className="flex flex-col items-center justify-center gap-2 px-4 py-7 text-center"
                >
                  <p className="text-xs font-medium pm-text-secondary">
                    No encontramos resultados para «{trimmedQuery}»
                  </p>
                  {spotlightFilter !== 'all' ? (
                    <button
                      type="button"
                      onClick={() => setSpotlightFilter('all')}
                      className="pm-btn-secondary pm-compact-btn rounded-full px-3 py-1 text-[11px] font-semibold"
                    >
                      Ver en Todo
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void setSearchQuery(trimmedQuery, true)}
                      className="pm-btn-secondary pm-compact-btn rounded-full px-3 py-1 text-[11px] font-semibold"
                    >
                      Reintentar búsqueda
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  void submitSearch(searchQuery);
                  setSpotlightOpen(false);
                  setActiveTab('Buscar');
                }}
                className="pm-btn-secondary flex w-full items-center justify-center gap-2 rounded-[10px] py-2.5 text-xs font-semibold"
              >
                <Disc3 className="h-3.5 w-3.5" />
                <span>Ver todos los resultados para «{trimmedQuery}»</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
