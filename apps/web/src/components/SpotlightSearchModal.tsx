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

  const likedTrackIdSet = useMemo(
    () => new Set(likedTracks.map((l) => l.trackId)),
    [likedTracks]
  );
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
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sbSearchPlaceholder = useRotatingSearchPlaceholder({ paused: Boolean(inputValue) });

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
    const id = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 20);
    return () => clearTimeout(id);
  }, [spotlightOpen]);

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
      className="pm-spotlight-backdrop fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[8vh]"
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
            if (typingTimerRef.current) {
              clearTimeout(typingTimerRef.current);
              typingTimerRef.current = null;
            }
            void submitSearch(inputValue);
            setSpotlightOpen(false);
            setActiveTab('Buscar');
          }}
          className="pm-input flex items-center gap-3 rounded-[14px] px-4 py-2.5 shadow-[0_24px_64px_rgba(0,0,0,0.45)] focus-within:border-[var(--pm-border-strong)]"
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
                void setSearchQuery('', true);
                inputRef.current?.focus();
              }}
              className="pm-text-tertiary pm-hover flex h-7 w-7 items-center justify-center rounded-full"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </form>

        {/* Floating Dropdown Card */}
        <div
          data-testid="spotlight-search-panel"
          className="pm-glass-regular mt-2 max-h-[68vh] overflow-y-auto rounded-[16px] p-2 shadow-[0_32px_84px_rgba(0,0,0,0.55)] pm-no-scrollbar"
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
                              void openArtistDetail(item.artistId);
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

                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => {
                              addRecentSearchTrack(t);
                              setSpotlightOpen(false);
                              void playTrack(t);
                            }}
                            className="block max-w-full truncate text-left text-[14px] font-semibold pm-text-primary hover:underline"
                          >
                            {t.title}
                          </button>
                          <div className="flex items-center gap-1.5 truncate text-xs pm-text-tertiary">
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
                          className="pm-text-tertiary pm-hover flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          aria-label={`Quitar ${t.title} de recientes`}
                          onClick={() => removeRecentSearchItem(item.id)}
                          className="pm-text-tertiary pm-hover flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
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
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => {
                                addRecentSearchTrack(t);
                                setSpotlightOpen(false);
                                void playTrack(t, recommendedTracks);
                              }}
                              className="block max-w-full truncate text-left text-[13.5px] font-semibold pm-text-primary hover:underline"
                            >
                              {t.title}
                            </button>
                            <div className="truncate text-xs pm-text-tertiary">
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
              {bestResult && (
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
                      className="group relative flex min-h-[124px] cursor-pointer flex-col justify-between overflow-hidden rounded-[16px] border border-white/[0.14] bg-[#0B0B0E] p-4 shadow-2xl"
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
                          className="pointer-events-none absolute inset-0 h-full w-full scale-[1.03] object-cover object-[50%_20%] transition-transform duration-500 ease-out group-hover:scale-[1.06]"
                        />
                      )}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/95 via-black/50 to-black/15"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/75 via-black/20 to-transparent"
                      />
                      <div className="relative z-10 flex items-center justify-between">
                        <span className="inline-flex items-center rounded-full border border-white/20 bg-black/45 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-white backdrop-blur-md">
                          Artista
                        </span>
                      </div>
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
                        className="pm-elevated pm-border flex items-center justify-between gap-3 rounded-[12px] border px-3 py-2.5"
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
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => {
                                addRecentSearchTrack(bestResult.item);
                                setSpotlightOpen(false);
                                void playTrack(bestResult.item, [bestResult.item]);
                              }}
                              className="block max-w-full truncate text-left text-[14px] font-bold pm-text-primary hover:underline"
                            >
                              {bestResult.item.title}
                            </button>
                            <div className="truncate text-xs pm-text-secondary">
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

              {searchResults.songs.length > 0 && (
                <div>
                  <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wide pm-text-tertiary">
                    CANCIONES
                  </div>
                  <div role="list" className="space-y-0.5">
                    {searchResults.songs.slice(0, 6).map((t) => (
                      <div
                        key={t.id}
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
                            void playTrack(t, [t]);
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

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                addRecentSearchTrack(t);
                                setSpotlightOpen(false);
                                void playTrack(t, [t]);
                              }}
                              className="block max-w-full truncate text-left text-[14px] font-semibold pm-text-primary hover:underline"
                            >
                              {t.title}
                            </button>
                            {likedTrackIdSet.has(t.id) ? (
                              <span className="shrink-0 rounded-full bg-white/[0.08] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider pm-text-secondary">
                                Me gusta
                              </span>
                            ) : recentTrackIdSet.has(t.id) ? (
                              <span className="shrink-0 rounded-full bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider pm-text-tertiary">
                                Buscado
                              </span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-1.5 truncate text-xs pm-text-tertiary">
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
                          className="pm-text-tertiary pm-hover flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {searchResults.artists.length > 0 && (
                <div>
                  <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wide pm-text-tertiary">
                    ARTISTAS
                  </div>
                  <div role="list" className="space-y-0.5">
                    {searchResults.artists.slice(0, 3).map((ar) => (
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
                          void openArtistDetail(ar.id);
                        }}
                        className="pm-hover flex h-13 w-full items-center gap-3 rounded-[10px] px-2 text-left transition-colors"
                      >
                        <img
                          src={ar.thumbnailUrl}
                          alt={ar.name}
                          className="h-9 w-9 shrink-0 rounded-full object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13.5px] font-semibold pm-text-primary">
                            {ar.name}
                          </div>
                          <div className="truncate text-xs pm-text-tertiary">
                            Artistas
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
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
