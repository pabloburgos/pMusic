import React, { useMemo } from 'react';
import { Compass, Loader2, Play, Search } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { formatDurationSec } from '@pmusic/core';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { optimizeArtworkUrl } from '../utils/image-opt.ts';
import { buildSearchHomeRecommendations } from '../utils/instant-search.ts';

export interface MobileSpotlightResultsSheetProps {
  open: boolean;
  query: string;
  onClose: () => void;
  onSelectQuery: (nextQuery: string) => void;
}

export const MobileSpotlightResultsSheet: React.FC<MobileSpotlightResultsSheetProps> = React.memo(
  ({ open, query, onClose, onSelectQuery }) => {
    const {
      themeId,
      isSearching,
      searchResults,
      bestResult,
      recentSearches,
      recentSearchItems,
      seedArtists,
      likedTracks,
      playHistory,
      playlists,
      favoriteArtists,
      homeShelves,
      affinityProfile,
      submitSearch,
      setActiveTab,
      playTrack,
      openArtistDetail,
      addRecentSearchTrack,
      addRecentSearchArtist,
    } = usePMusicStore(
      useShallow((s) => ({
        themeId: s.themeId,
        isSearching: s.isSearching,
        searchResults: s.searchResults,
        bestResult: s.bestResult,
        recentSearches: s.recentSearches,
        recentSearchItems: s.recentSearchItems,
        seedArtists: s.seedArtists,
        likedTracks: s.likedTracks,
        playHistory: s.playHistory,
        playlists: s.playlists,
        favoriteArtists: s.favoriteArtists,
        homeShelves: s.homeShelves,
        affinityProfile: s.affinityProfile,
        submitSearch: s.submitSearch,
        setActiveTab: s.setActiveTab,
        playTrack: s.playTrack,
        openArtistDetail: s.openArtistDetail,
        addRecentSearchTrack: s.addRecentSearchTrack,
        addRecentSearchArtist: s.addRecentSearchArtist,
      }))
    );

    const hasQuery = query.trim().length > 0;
    const isLight = themeId === 'nordic-light';

    const { recommendedTracks, recommendedArtists } = useMemo(() => {
      if (!open || hasQuery) {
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
      open,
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

    if (!open) return null;

    const songs = searchResults.songs.slice(0, 6);

    return (
      <>
        <div
          aria-hidden="true"
          data-testid="mobile-spotlight-backdrop"
          onClick={onClose}
          className="pm-spotlight-backdrop fixed inset-0 z-[44] bg-black/55 backdrop-blur-sm"
        />

        <div
          role="dialog"
          aria-modal="false"
          aria-label="Resultados rápidos"
          data-testid="mobile-spotlight-sheet"
          className={`pm-popover-enter fixed inset-x-3 bottom-[calc(4.9rem+max(0.65rem,var(--pm-safe-bottom,env(safe-area-inset-bottom))))] z-[46] max-h-[min(64dvh,460px)] origin-bottom overflow-y-auto rounded-[24px] p-3.5 pm-no-scrollbar backdrop-blur-2xl ${
            isLight
              ? 'bg-[#FAF7F1]/96 text-[#1C1915] shadow-[0_18px_50px_rgba(28,25,21,0.18)]'
              : 'pm-hud-dark bg-[#141418]/96 text-white shadow-[0_24px_64px_rgba(0,0,0,0.82)]'
          }`}
        >
          {!hasQuery ? (
            <div className="space-y-3">
              {recentSearchItems.length > 0 ? (
                <div className="space-y-1.5">
                  <div
                    className={`px-1 text-[11px] font-bold uppercase tracking-wider ${
                      isLight ? 'text-[#575046]' : 'text-white/55'
                    }`}
                  >
                    Recientes
                  </div>
                  {recentSearchItems.slice(0, 4).map((item) =>
                    item.kind === 'artist' ? (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          addRecentSearchArtist({
                            id: item.artistId,
                            name: item.name,
                            thumbnailUrl: item.thumbnailUrl,
                          });
                          onClose();
                          void openArtistDetail(item.artistId);
                        }}
                        className={`flex w-full items-center gap-3 rounded-[14px] p-2 text-left transition-colors ${
                          isLight ? 'hover:bg-black/[0.06]' : 'hover:bg-white/[0.08]'
                        }`}
                      >
                        <img
                          src={item.thumbnailUrl}
                          alt={item.name}
                          className="h-10 w-10 shrink-0 rounded-full object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-bold">{item.name}</div>
                          <div
                            className={`text-[11px] ${
                              isLight ? 'text-[#575046]' : 'text-white/60'
                            }`}
                          >
                            Artista
                          </div>
                        </div>
                      </button>
                    ) : (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          addRecentSearchTrack(item.track);
                          onClose();
                          void playTrack(item.track, [item.track]);
                        }}
                        className={`flex w-full items-center gap-3 rounded-[14px] p-2 text-left transition-colors ${
                          isLight ? 'hover:bg-black/[0.06]' : 'hover:bg-white/[0.08]'
                        }`}
                      >
                        <img
                          src={item.track.thumbnailUrl}
                          alt={item.track.title}
                          className="h-10 w-10 shrink-0 rounded-[9px] object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-bold">{item.track.title}</div>
                          <div
                            className={`truncate text-[11px] ${
                              isLight ? 'text-[#575046]' : 'text-white/60'
                            }`}
                          >
                            {item.track.artists.map((a) => a.name).join(', ')}
                          </div>
                        </div>
                      </button>
                    )
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <div
                    className={`px-1 text-[11px] font-bold uppercase tracking-wider ${
                      isLight ? 'text-[#575046]' : 'text-white/55'
                    }`}
                  >
                    Búsqueda rápida
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(recentSearches.length > 0
                      ? recentSearches.slice(0, 6)
                      : seedArtists.slice(0, 6).map((s) => s.displayName)
                    ).map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => onSelectQuery(term)}
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                          isLight
                            ? 'bg-black/[0.06] text-[#1C1915] hover:bg-black/[0.11]'
                            : 'bg-white/[0.08] text-white hover:bg-white/[0.14]'
                        }`}
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(recommendedArtists.length > 0 || recommendedTracks.length > 0) && (
                <div className="space-y-2 pt-1">
                  <div
                    className={`flex items-center gap-1.5 px-1 text-[11px] font-bold uppercase tracking-wider ${
                      isLight ? 'text-[#575046]' : 'text-white/55'
                    }`}
                  >
                    <Compass className="h-3.5 w-3.5" />
                    <span>Para ti</span>
                  </div>
                  {recommendedArtists.length > 0 && (
                    <div className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1 pm-no-scrollbar">
                      {recommendedArtists.slice(0, 5).map((ar) => (
                        <button
                          key={`m-rec-ar-${ar.id}-${ar.name}`}
                          type="button"
                          onClick={() => {
                            addRecentSearchArtist({
                              id: ar.id,
                              name: ar.name,
                              thumbnailUrl: ar.thumbnailUrl,
                            });
                            onClose();
                            void openArtistDetail(ar.id, {
                              name: ar.name,
                              thumbnailUrl: ar.thumbnailUrl,
                            });
                          }}
                          className={`inline-flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-3 text-xs font-semibold ${
                            isLight
                              ? 'bg-black/[0.06] text-[#1C1915]'
                              : 'bg-white/[0.08] text-white'
                          }`}
                        >
                          <img
                            src={ar.thumbnailUrl}
                            alt={ar.name}
                            className="h-6 w-6 rounded-full object-cover"
                          />
                          <span>{ar.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {recommendedTracks.slice(0, 4).map((tr) => (
                    <button
                      key={`m-rec-tr-${tr.id}`}
                      type="button"
                      onClick={() => {
                        addRecentSearchTrack(tr);
                        onClose();
                        void playTrack(tr, [tr]);
                      }}
                      className={`flex w-full items-center gap-3 rounded-[14px] p-2 text-left transition-colors ${
                        isLight ? 'hover:bg-black/[0.06]' : 'hover:bg-white/[0.08]'
                      }`}
                    >
                      <img
                        src={tr.thumbnailUrl}
                        alt={tr.title}
                        className="h-10 w-10 shrink-0 rounded-[9px] object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold">{tr.title}</div>
                        <div
                          className={`truncate text-[11px] ${
                            isLight ? 'text-[#575046]' : 'text-white/60'
                          }`}
                        >
                          {tr.artists.map((a) => a.name).join(', ')}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {isSearching && songs.length === 0 && !bestResult && (
                <div className="flex items-center justify-center gap-2 py-8 text-xs opacity-70">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Buscando «{query.trim()}»…</span>
                </div>
              )}

              {bestResult && bestResult.kind === 'artist' && (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    addRecentSearchArtist({
                      id: bestResult.item.id,
                      name: bestResult.item.name,
                      thumbnailUrl: bestResult.item.thumbnailUrl,
                    });
                    onClose();
                    void openArtistDetail(bestResult.item.id, {
                      name: bestResult.item.name,
                      thumbnailUrl: bestResult.item.thumbnailUrl,
                    });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onClose();
                      void openArtistDetail(bestResult.item.id, {
                        name: bestResult.item.name,
                        thumbnailUrl: bestResult.item.thumbnailUrl,
                      });
                    }
                  }}
                  className="relative flex items-center gap-3 overflow-hidden rounded-[16px] p-3 text-white shadow-md cursor-pointer"
                  style={{ backgroundColor: '#1B1B22' }}
                >
                  {bestResult.item.thumbnailUrl && (
                    <img
                      src={optimizeArtworkUrl(bestResult.item.thumbnailUrl, 'banner')}
                      alt=""
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-40 blur-md scale-110"
                    />
                  )}
                  <img
                    src={bestResult.item.thumbnailUrl}
                    alt={bestResult.item.name}
                    className="relative z-10 h-12 w-12 shrink-0 rounded-full object-cover shadow"
                  />
                  <div className="relative z-10 min-w-0 flex-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-white/75">
                      Mejor resultado · Artista
                    </div>
                    <div className="truncate text-sm font-black text-white">
                      {bestResult.item.name}
                    </div>
                  </div>
                </div>
              )}

              {bestResult && bestResult.kind === 'song' && (
                <button
                  type="button"
                  onClick={() => {
                    addRecentSearchTrack(bestResult.item);
                    onClose();
                    void playTrack(bestResult.item, [bestResult.item, ...songs]);
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-[16px] p-2.5 text-left transition-colors ${
                    isLight ? 'bg-black/[0.06]' : 'bg-white/[0.08]'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <img
                      src={bestResult.item.thumbnailUrl}
                      alt={bestResult.item.title}
                      className="h-11 w-11 shrink-0 rounded-[10px] object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider opacity-60">
                        Mejor resultado
                      </div>
                      <div className="truncate text-xs font-extrabold">{bestResult.item.title}</div>
                      <div className="truncate text-[11px] opacity-70">
                        {bestResult.item.artists.map((a) => a.name).join(', ')}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                      isLight ? 'bg-[#1C1915] text-white' : 'bg-white text-[#070709]'
                    }`}
                  >
                    <Play className="h-3.5 w-3.5 translate-x-[0.5px] fill-current" />
                  </span>
                </button>
              )}

              {songs.length > 0 && (
                <div className="space-y-1">
                  {songs.map((song, idx) => (
                    <button
                      key={`ms-${song.id}-${idx}`}
                      type="button"
                      onClick={() => {
                        addRecentSearchTrack(song);
                        onClose();
                        void playTrack(song, songs);
                      }}
                      className={`flex w-full items-center justify-between gap-2.5 rounded-[14px] p-2 text-left transition-colors ${
                        isLight ? 'hover:bg-black/[0.06]' : 'hover:bg-white/[0.08]'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <img
                          src={song.thumbnailUrl}
                          alt={song.title}
                          className="h-10 w-10 shrink-0 rounded-[9px] object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-bold">{song.title}</div>
                          <div
                            className={`truncate text-[11px] ${
                              isLight ? 'text-[#575046]' : 'text-white/60'
                            }`}
                          >
                            {song.artists.map((a) => a.name).join(', ')}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`tabular-nums shrink-0 text-[11px] ${
                          isLight ? 'text-[#575046]' : 'text-white/50'
                        }`}
                      >
                        {formatDurationSec(song.durationSec)}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {!isSearching && songs.length === 0 && !bestResult && (
                <div className="py-6 text-center text-xs opacity-65">
                  No encontramos coincidencias para «{query.trim()}»
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  void submitSearch(query);
                  setActiveTab('Buscar');
                  onClose();
                }}
                className={`flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-xs font-bold transition-colors ${
                  isLight
                    ? 'bg-[#1C1915] text-white hover:opacity-90'
                    : 'bg-white text-[#070709] hover:bg-white/90'
                }`}
              >
                <Search className="h-3.5 w-3.5" />
                <span>Ver todos los resultados</span>
              </button>
            </div>
          )}
        </div>
      </>
    );
  }
);
MobileSpotlightResultsSheet.displayName = 'MobileSpotlightResultsSheet';
