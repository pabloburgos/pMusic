import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  Download,
  Infinity as InfinityIcon,
  ListStart,
  Loader2,
  Maximize2,
  Mic2,
  MoreHorizontal,
  PanelRightClose,
  Plus,
  QrCode,
  Search,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import type { Track } from '@pmusic/core';
import { usePMusicStore } from '../store/usePMusicStore.ts';
import { getMiddleClickQueueProps } from '../utils/middle-click-queue.ts';
import { ArtistLinks } from './ArtistLinks.tsx';
import { LiquidHeartIcon } from './LiquidHeartIcon.tsx';
import { MarqueeText } from './MarqueeText.tsx';
import { TrackArtwork } from './TrackArtwork.tsx';
import { UserAvatar } from './UserAvatar.tsx';
import { VirtualizedTrackList } from './VirtualizedTrackList.tsx';
import {
  clearDraggedTrack,
  getDraggedTrack,
  readTracksFromDropEvent,
  setDraggedTrack,
} from '../utils/track-dnd.ts';
import {
  endFreeTrackDrag,
  hitTestTrackDropTarget,
  startFreeTrackDrag,
  subscribeFreeTrackDrag,
  updateFreeTrackDrag,
} from '../utils/free-track-drag.ts';

export interface DesktopRightPanelProps {
  isShortViewport: boolean;
}

export const DesktopRightPanel: React.FC<DesktopRightPanelProps> = React.memo(
  ({ isShortViewport }) => {
    const {
      rightPanelOpen,
      playerBarStyle,
      currentTrack,
      queue,
      queueIndex,
      recommendedQueue,
      isLoadingRecommendedQueue,
      autoplayEnabled,
      likedTracks,
      offlineDownloads,
      marqueeTextEnabled,
      reducedMotionPref,
      isTransitioning,
      outgoingTransitionTrack,
      incomingTransitionTrack,
      isAppHidden,
      nowPlayingOpen,
      activeJamSession,
      activeJamRole,
      activeJamParticipants,
      setRightPanelOpen,
      setNowPlayingOpen,
      setNowPlayingTab,
      toggleLike,
      likeTrackIfNeeded,
      downloadTrackOffline,
      openTrackMenu,
      playTrack,
      moveQueueItem,
      removeQueueItem,
      insertTracksIntoQueueAt,
      clearTrackSelection,
      addTracksToPlaylistBatch,
      addTrackToActiveJam,
      modifyJamQueueAsGuest,
      setJamInviteModalOpen,
      searchTracksForPlaylist,
      promoteRecommendedTrack,
      loadMoreRecommendedQueue,
      dismissRecommendedTrack,
      moveRecommendedQueueItem,
      showToast,
    } = usePMusicStore(
      useShallow((s) => ({
        rightPanelOpen: s.rightPanelOpen,
        playerBarStyle: s.playerBarStyle,
        currentTrack: s.currentTrack,
        queue: s.queue,
        queueIndex: s.queueIndex,
        recommendedQueue: s.recommendedQueue,
        isLoadingRecommendedQueue: s.isLoadingRecommendedQueue,
        autoplayEnabled: s.autoplayEnabled,
        likedTracks: s.likedTracks,
        offlineDownloads: s.offlineDownloads,
        marqueeTextEnabled: s.marqueeTextEnabled,
        reducedMotionPref: s.reducedMotionPref,
        isTransitioning: s.isTransitioning,
        outgoingTransitionTrack: s.outgoingTransitionTrack,
        incomingTransitionTrack: s.incomingTransitionTrack,
        isAppHidden: s.isAppHidden,
        nowPlayingOpen: s.nowPlayingOpen,
        activeJamSession: s.activeJamSession,
        activeJamRole: s.activeJamRole,
        activeJamParticipants: s.activeJamParticipants,
        setRightPanelOpen: s.setRightPanelOpen,
        setNowPlayingOpen: s.setNowPlayingOpen,
        setNowPlayingTab: s.setNowPlayingTab,
        toggleLike: s.toggleLike,
        likeTrackIfNeeded: s.likeTrackIfNeeded,
        downloadTrackOffline: s.downloadTrackOffline,
        openTrackMenu: s.openTrackMenu,
        playTrack: s.playTrack,
        moveQueueItem: s.moveQueueItem,
        removeQueueItem: s.removeQueueItem,
        insertTracksIntoQueueAt: s.insertTracksIntoQueueAt,
        clearTrackSelection: s.clearTrackSelection,
        addTracksToPlaylistBatch: s.addTracksToPlaylistBatch,
        addTrackToActiveJam: s.addTrackToActiveJam,
        modifyJamQueueAsGuest: s.modifyJamQueueAsGuest,
        setJamInviteModalOpen: s.setJamInviteModalOpen,
        searchTracksForPlaylist: s.searchTracksForPlaylist,
        promoteRecommendedTrack: s.promoteRecommendedTrack,
        loadMoreRecommendedQueue: s.loadMoreRecommendedQueue,
        dismissRecommendedTrack: s.dismissRecommendedTrack,
        moveRecommendedQueueItem: s.moveRecommendedQueueItem,
        showToast: s.showToast,
      }))
    );

    const [freeDragHoverQueue, setFreeDragHoverQueue] = useState(false);
    useEffect(() => {
      return subscribeFreeTrackDrag((snap) => {
        const next = Boolean(snap?.dropQueue);
        setFreeDragHoverQueue((prev) => (prev === next ? prev : next));
      });
    }, []);

    const [sbInfDragState, setSbInfDragState] = useState<{
      fromIdx: number;
      deltaY: number;
      rowHeight: number;
    } | null>(null);
    const sbInfDragRef = useRef<{
      fromIdx: number;
      startY: number;
      deltaY: number;
      rowHeight: number;
    } | null>(null);

    const [sidebarPointerDragShift, setSidebarPointerDragShift] = useState<{
      key: string;
      fromIdx: number;
      targetIdx: number;
      rowHeight: number;
      insideList: boolean;
    } | null>(null);
    const rightAsideRef = useRef<HTMLElement | null>(null);
    const sidebarQueueRef = useRef<HTMLDivElement | null>(null);
    const [sidebarQueueDropPos, setSidebarQueueDropPos] = useState<{
      idx: number;
      edge: 'top' | 'bottom';
    } | null>(null);
    const [sidebarQueueHeaderDrop, setSidebarQueueHeaderDrop] = useState(false);
    const [sidebarQueueEndDrop, setSidebarQueueEndDrop] = useState(false);
    const [sidebarSearchQuery, setSidebarSearchQuery] = useState('');
    const [sidebarSearchResults, setSidebarSearchResults] = useState<Track[]>([]);
    const [sidebarSearchLoading, setSidebarSearchLoading] = useState(false);
    const [sidebarAddedIds, setSidebarAddedIds] = useState<Record<string, boolean>>({});

    useEffect(() => {
      const q = sidebarSearchQuery.trim();
      if (!q) {
        setSidebarSearchResults([]);
        setSidebarSearchLoading(false);
        return;
      }
      let cancelled = false;
      setSidebarSearchLoading(true);
      const timer = setTimeout(() => {
        void searchTracksForPlaylist(q)
          .then((tracks) => {
            if (!cancelled) {
              setSidebarSearchResults(tracks.slice(0, 5));
              setSidebarSearchLoading(false);
            }
          })
          .catch(() => {
            if (!cancelled) {
              setSidebarSearchResults([]);
              setSidebarSearchLoading(false);
            }
          });
      }, 220);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }, [sidebarSearchQuery, searchTracksForPlaylist]);

    const isGuestInJam = activeJamRole === 'guest' && Boolean(activeJamSession?.active);
    const isLiked = likedTracks.some((l) => l.trackId === currentTrack.id);
    const dlStatus = offlineDownloads[currentTrack.id] ?? 'idle';
    const crossfadePairActive = Boolean(
      !isAppHidden &&
        !nowPlayingOpen &&
        isTransitioning &&
        outgoingTransitionTrack &&
        incomingTransitionTrack &&
        outgoingTransitionTrack.id !== incomingTransitionTrack.id
    );

    const upNextTracks = useMemo(
      () =>
        isGuestInJam
          ? activeJamSession!.queue.filter((t) => t.id !== (activeJamSession?.currentTrack?.id ?? ''))
          : queue.slice(queueIndex + 1),
      [isGuestInJam, activeJamSession, queue, queueIndex]
    );

    const infiniteSentinelRef = useRef<HTMLDivElement | null>(null);
    const lastInfLoadTriggerMsRef = useRef<number>(0);

    const infiniteQueueTracks = useMemo(() => {
      if (isGuestInJam || !autoplayEnabled || recommendedQueue.length === 0) return [];
      const inQueueIds = new Set<string>(queue.slice(queueIndex).map((t) => t.id));
      inQueueIds.add(currentTrack.id);
      return recommendedQueue.filter((r) => !inQueueIds.has(r.id));
    }, [isGuestInJam, autoplayEnabled, recommendedQueue, queue, queueIndex, currentTrack.id]);

    useEffect(() => {
      if (isGuestInJam || !autoplayEnabled) return;
      const sentinel = infiniteSentinelRef.current;
      if (!sentinel || typeof IntersectionObserver === 'undefined') return;
      const obs = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          const now = Date.now();
          if (now - lastInfLoadTriggerMsRef.current < 700) return;
          lastInfLoadTriggerMsRef.current = now;
          void loadMoreRecommendedQueue();
        },
        { root: rightAsideRef.current, rootMargin: '280px 0px' }
      );
      obs.observe(sentinel);
      return () => obs.disconnect();
    }, [isGuestInJam, autoplayEnabled, loadMoreRecommendedQueue, infiniteQueueTracks.length]);

    // Stable occurrence-based keys so shifting queueIndex=0 -> 1 never unmounts/re-renders surviving rows
    const stableUpNextKeys = useMemo(() => {
      const seen = new Map<string, number>();
      return upNextTracks.map((t) => {
        const occ = (seen.get(t.id) ?? 0) + 1;
        seen.set(t.id, occ);
        return occ === 1 ? t.id : `${t.id}#${occ}`;
      });
    }, [upNextTracks]);

    return (
      <aside
        ref={rightAsideRef}
        data-testid="desktop-right-panel"
        data-panel-open={rightPanelOpen ? 'true' : 'false'}
        aria-hidden={!rightPanelOpen}
        aria-label="En reproducción y siguiente"
        className={`pm-right-panel-liner pm-right-panel-shell hidden h-full shrink-0 flex-col pm-no-scrollbar min-[920px]:flex ${
          rightPanelOpen
            ? `w-[264px] xl:w-[304px] opacity-100 translate-x-0 px-2.5 py-2 lg:px-3 lg:py-2.5 overflow-y-auto ${
                playerBarStyle === 'floating-island' ? 'pb-24' : ''
              }`
            : 'w-0 min-w-0 opacity-0 translate-x-4 p-0 pointer-events-none overflow-hidden -ml-1.5 sm:-ml-3'
        }`}
      >
        <div className="pm-right-panel-inner flex w-full flex-col gap-4">
          <div className="flex shrink-0 items-center justify-between">
            <span className="text-xs font-bold tracking-wide pm-text-secondary">
              EN REPRODUCCIÓN
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Expandir reproductor"
                onClick={() => setNowPlayingOpen(true)}
                tabIndex={rightPanelOpen ? undefined : -1}
                className="pm-icon-btn pm-pressable inline-flex h-7 w-7 items-center justify-center"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Ocultar panel derecho"
                onClick={() => setRightPanelOpen(false)}
                tabIndex={rightPanelOpen ? undefined : -1}
                className="pm-icon-btn pm-pressable inline-flex h-7 w-7 items-center justify-center"
              >
                <PanelRightClose className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {isShortViewport ? (
            <div
              data-testid="right-panel-compact-nowplaying"
              className="flex shrink-0 items-center justify-between gap-2.5 rounded-[12px] bg-[var(--pm-bg-surface)] p-2"
            >
              <button
                type="button"
                aria-label="Abrir vista de canción"
                onClick={() => setNowPlayingOpen(true)}
                className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[9px]"
              >
                <TrackArtwork
                  trackId={currentTrack.id}
                  src={currentTrack.thumbnailUrl}
                  title={currentTrack.title}
                  artistName={currentTrack.artists[0]?.name}
                  artistId={currentTrack.artists[0]?.id}
                  alt={currentTrack.title}
                  variant="mini"
                  loading="eager"
                  imgClassName="h-full w-full object-cover"
                />
              </button>
              <div
                className="min-w-0 flex-1"
              >
                <button
                  type="button"
                  onClick={() => setNowPlayingOpen(true)}
                  className="block max-w-full truncate text-left text-[13px] font-bold pm-text-primary hover:underline"
                >
                  {currentTrack.title}
                </button>
                <div className="truncate text-[11.5px] pm-text-secondary">
                  <ArtistLinks
                    artists={currentTrack.artists}
                    className="inline-flex whitespace-nowrap !py-0"
                    linkClassName="hover:underline hover:text-[var(--pm-text-primary)]"
                  />
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  aria-label={isLiked ? 'Quitar de Me gusta' : 'Añadir a Me gusta'}
                  onClick={() => void toggleLike(currentTrack)}
                  className={`pm-icon-btn inline-flex h-7 w-7 items-center justify-center ${
                    isLiked ? '!text-rose-500' : ''
                  }`}
                >
                  <LiquidHeartIcon liked={isLiked} className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Más opciones para ${currentTrack.title}`}
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    openTrackMenu(currentTrack, r.left - 220, r.bottom + 6);
                  }}
                  className="pm-icon-btn inline-flex h-7 w-7 items-center justify-center"
                >
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div data-surface="content" className="shrink-0 space-y-3">
              <div
                draggable
                onDragStart={(e) => setDraggedTrack(e, currentTrack)}
                onDragEnd={() => clearDraggedTrack()}
                className="relative cursor-grab overflow-hidden rounded-[14px] active:cursor-grabbing"
              >
                <button
                  type="button"
                  aria-label="Abrir vista de canción"
                  onClick={() => setNowPlayingOpen(true)}
                  tabIndex={rightPanelOpen ? undefined : -1}
                  className="relative block aspect-square w-full overflow-hidden rounded-[14px] shadow-xl"
                >
                  <TrackArtwork
                    trackId={currentTrack.id}
                    src={currentTrack.thumbnailHighUrl ?? currentTrack.thumbnailUrl}
                    title={currentTrack.title}
                    artistName={currentTrack.artists[0]?.name}
                    artistId={currentTrack.artists[0]?.id}
                    alt={currentTrack.title}
                    variant="card"
                    loading="eager"
                    draggable={false}
                    imgClassName="pointer-events-none h-full w-full select-none object-cover"
                  />
                </button>
              </div>

              <div className="flex items-start justify-between gap-2">
                <div
                  draggable
                  onDragStart={(e) => setDraggedTrack(e, currentTrack)}
                  onDragEnd={() => clearDraggedTrack()}
                  className="min-w-0 flex-1 cursor-grab active:cursor-grabbing"
                >
                  <MarqueeText
                    disabled={!marqueeTextEnabled || reducedMotionPref || crossfadePairActive}
                    testId="right-title-marquee"
                    className="w-full"
                  >
                    <button
                      type="button"
                      onClick={() => setNowPlayingOpen(true)}
                      tabIndex={rightPanelOpen ? undefined : -1}
                      className="block text-left text-[17px] font-bold pm-text-primary hover:underline"
                    >
                      {currentTrack.title}
                    </button>
                  </MarqueeText>
                  <MarqueeText
                    disabled={!marqueeTextEnabled || reducedMotionPref || crossfadePairActive}
                    testId="right-artist-marquee"
                    className="mt-0.5 w-full text-[13px] pm-text-secondary"
                  >
                    <ArtistLinks
                      artists={currentTrack.artists}
                      className="inline-flex whitespace-nowrap !py-0"
                      linkClassName="hover:underline hover:text-[var(--pm-text-primary)]"
                    />
                  </MarqueeText>
                </div>

                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    aria-label={isLiked ? 'Quitar de Me gusta' : 'Añadir a Me gusta'}
                    onClick={() => void toggleLike(currentTrack)}
                    tabIndex={rightPanelOpen ? undefined : -1}
                    className={`pm-icon-btn inline-flex h-8 w-8 items-center justify-center ${
                      isLiked ? '!text-rose-500' : ''
                    }`}
                  >
                    <LiquidHeartIcon liked={isLiked} className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Descargar canción offline"
                    onClick={() => void downloadTrackOffline(currentTrack)}
                    tabIndex={rightPanelOpen ? undefined : -1}
                    className="pm-icon-btn inline-flex h-8 w-8 items-center justify-center"
                  >
                    {dlStatus === 'downloading' ? (
                      <Loader2 className="h-4 w-4 animate-spin pm-text-primary" />
                    ) : dlStatus === 'downloaded' ? (
                      <Check className="h-4 w-4 text-emerald-500" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={`Más opciones para ${currentTrack.title}`}
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      openTrackMenu(currentTrack, r.left - 220, r.bottom + 6);
                    }}
                    tabIndex={rightPanelOpen ? undefined : -1}
                    className="pm-icon-btn inline-flex h-8 w-8 items-center justify-center"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setNowPlayingOpen(true);
                  setNowPlayingTab('Letras');
                }}
                tabIndex={rightPanelOpen ? undefined : -1}
                className="group/lyr pm-pressable flex w-full items-center justify-between rounded-[10px] bg-[var(--pm-bg-surface)] px-3 py-2.5 text-xs font-semibold pm-text-secondary transition-colors hover:bg-[var(--pm-bg-hover)] hover:text-[var(--pm-text-primary)]"
              >
                <span className="inline-flex items-center gap-2">
                  <Mic2 className="h-3.5 w-3.5" />
                  <span>Ver letras sincronizadas</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 opacity-60 transition-transform duration-200 group-hover/lyr:translate-x-0.5" />
              </button>
            </div>
          )}

          {/* Next in Queue Preview + Infinite Queue */}
          <div
            data-track-drop-queue="true"
            className={`space-y-2.5 rounded-[12px] pt-2 transition-colors ${
              freeDragHoverQueue ? 'bg-white/[0.06] ring-1 ring-inset ring-white/25' : ''
            }`}
          >
            <div
              onDragOver={(e) => {
                const hasExtTrack =
                  Boolean(getDraggedTrack()) ||
                  Boolean(e.dataTransfer?.types?.includes('application/x-pmusic-track')) ||
                  Boolean(e.dataTransfer?.types?.includes('application/x-pmusic-tracks'));
                if (!hasExtTrack) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                setSidebarQueueHeaderDrop(true);
                setSidebarQueueDropPos(null);
                setSidebarQueueEndDrop(false);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setSidebarQueueHeaderDrop(false);
                }
              }}
              onDrop={(e) => {
                setSidebarQueueHeaderDrop(false);
                const dropped = readTracksFromDropEvent(e);
                if (dropped.length === 0) return;
                e.preventDefault();
                if (isGuestInJam) {
                  if (!activeJamSession?.allowGuestDirectAdd) {
                    showToast('Solo el anfitrión permite añadir temas');
                    return;
                  }
                  for (const tr of dropped) void addTrackToActiveJam(tr, true);
                } else {
                  insertTracksIntoQueueAt(dropped, queueIndex + 1);
                  clearTrackSelection();
                }
              }}
              className={`flex items-center justify-between gap-2 rounded-[8px] transition-colors ${
                sidebarQueueHeaderDrop
                  ? 'shadow-[inset_0_-2px_0_0_rgba(255,255,255,0.85)] bg-white/[0.08] px-1.5 py-1'
                  : ''
              }`}
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-xs font-bold pm-text-primary">
                  {activeJamSession?.active
                    ? `Cola de Jam · ${activeJamSession.code}`
                    : 'A continuación'}
                </span>
                {upNextTracks.length > 0 && (
                  <span className="shrink-0 text-[10.5px] font-semibold pm-text-tertiary">
                    ({upNextTracks.length})
                  </span>
                )}
                {activeJamSession?.active && (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 animate-pulse" />
                )}
              </div>
              {activeJamSession?.active && activeJamParticipants.length > 0 && (
                <div
                  data-testid="right-panel-jam-participants"
                  title={`En la Jam: ${activeJamParticipants.map((p) => p.displayName).join(', ')}`}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/14 px-2 py-0.5 text-[10px] font-bold text-emerald-300"
                >
                  <span>{activeJamParticipants.length} dentro</span>
                </div>
              )}
              <div className="flex shrink-0 items-center gap-1.5">
                {activeJamSession?.active && (
                  <button
                    type="button"
                    onClick={() => setJamInviteModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10.5px] font-bold text-emerald-300 hover:bg-emerald-500/30"
                    title="Invitar amigos o mostrar QR"
                  >
                    <QrCode className="h-3 w-3" />
                    Invitar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setNowPlayingOpen(true);
                    setNowPlayingTab('Cola');
                  }}
                  className="text-[11px] font-semibold pm-text-secondary hover:text-[var(--pm-text-primary)]"
                >
                  Abrir cola
                </button>
              </div>
            </div>

            {/* Compact Quick Search to Add Songs Straight to Queue or Active Jam */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 pm-text-tertiary" />
              <input
                type="text"
                data-testid="sidebar-queue-search-input"
                value={sidebarSearchQuery}
                onChange={(e) => setSidebarSearchQuery(e.target.value)}
                placeholder={
                  activeJamSession?.active
                    ? 'Añadir tema a la Jam…'
                    : 'Añadir canción a la cola…'
                }
                aria-label="Buscar canción para añadir a la cola"
                className="w-full rounded-[10px] border-none bg-[var(--pm-bg-input)] py-1.5 pl-8 pr-7 text-[12px] pm-text-primary placeholder:pm-text-tertiary focus:bg-[var(--pm-bg-hover)] focus:outline-none"
              />
              {sidebarSearchQuery.length > 0 && (
                <button
                  type="button"
                  aria-label="Limpiar búsqueda de cola"
                  onClick={() => setSidebarSearchQuery('')}
                  className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full pm-text-tertiary hover:bg-white/10 hover:text-[var(--pm-text-primary)]"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {sidebarSearchQuery.trim().length > 0 && (
              <div
                data-testid="sidebar-queue-search-results"
                className="space-y-1 rounded-[12px] bg-[var(--pm-bg-surface)] p-1.5"
              >
                {sidebarSearchLoading ? (
                  <div className="flex items-center justify-center py-3">
                    <Loader2 className="h-4 w-4 animate-spin pm-text-tertiary" />
                  </div>
                ) : sidebarSearchResults.length === 0 ? (
                  <div className="py-2 text-center text-[11px] pm-text-tertiary">
                    Sin resultados
                  </div>
                ) : (
                  sidebarSearchResults.map((resTrack) => {
                    const wasAdded = Boolean(sidebarAddedIds[resTrack.id]);
                    return (
                      <div
                        key={`sb-search-${resTrack.id}`}
                        data-testid={`sidebar-queue-search-result-${resTrack.id}`}
                        className="pm-hover flex items-center gap-2 rounded-[8px] p-1"
                      >
                        <div className="h-8 w-8 shrink-0 overflow-hidden rounded-[5px]">
                          <TrackArtwork
                            trackId={resTrack.id}
                            src={resTrack.thumbnailUrl}
                            title={resTrack.title}
                            artistName={resTrack.artists[0]?.name}
                            artistId={resTrack.artists[0]?.id}
                            alt={resTrack.title}
                            variant="mini"
                            imgClassName="h-full w-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[12px] font-medium pm-text-primary">
                            {resTrack.title}
                          </div>
                          <div className="truncate text-[10.5px] pm-text-tertiary">
                            {resTrack.artists.map((a) => a.name).join(', ')}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          {(!isGuestInJam || activeJamSession?.allowGuestDirectAdd) && (
                            <button
                              type="button"
                              title="Reproducir a continuación"
                              aria-label={`Poner ${resTrack.title} a continuación`}
                              onClick={() => {
                                void addTrackToActiveJam(resTrack, true);
                                setSidebarAddedIds((p) => ({ ...p, [resTrack.id]: true }));
                              }}
                              className="pm-pressable flex h-6 w-6 items-center justify-center rounded-full pm-text-secondary hover:bg-white/15 hover:text-[var(--pm-text-primary)]"
                            >
                              <ListStart className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            title={
                              activeJamSession?.active
                                ? 'Añadir a la Jam'
                                : 'Añadir al final de la cola'
                            }
                            aria-label={`Añadir ${resTrack.title} a la cola`}
                            onClick={() => {
                              void addTrackToActiveJam(resTrack, false);
                              setSidebarAddedIds((p) => ({ ...p, [resTrack.id]: true }));
                            }}
                            className="pm-pressable flex h-6 w-6 items-center justify-center rounded-full pm-text-secondary hover:bg-white/15 hover:text-[var(--pm-text-primary)]"
                          >
                            {wasAdded ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Plus className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            <div ref={sidebarQueueRef} className="space-y-1">
              <VirtualizedTrackList
                listKey={isGuestInJam ? 'jam-q' : 'main-q'}
                items={upNextTracks}
                scrollContainerRef={rightAsideRef}
                rowHeight={52}
                overscan={8}
                initialChunk={20}
                getKey={(_, offset) => stableUpNextKeys[offset] ?? `${upNextTracks[offset]?.id ?? 'q'}#${offset}`}
                className="space-y-1"
                renderRow={(track, offset) => {
                  const realIdx = queueIndex + 1 + offset;
                  const rowKey = stableUpNextKeys[offset] ?? `${track.id}#${offset}`;
                  const isSidebarPtrDragging = sidebarPointerDragShift?.key === rowKey;
                  const sidebarShiftY = (() => {
                    if (
                      !sidebarPointerDragShift ||
                      isSidebarPtrDragging ||
                      !sidebarPointerDragShift.insideList
                    ) {
                      return 0;
                    }
                    const { fromIdx, targetIdx, rowHeight } = sidebarPointerDragShift;
                    if (fromIdx < targetIdx && realIdx > fromIdx && realIdx <= targetIdx) {
                      return -rowHeight;
                    }
                    if (fromIdx > targetIdx && realIdx >= targetIdx && realIdx < fromIdx) {
                      return rowHeight;
                    }
                    return 0;
                  })();
                  const extDropEdge =
                    sidebarQueueDropPos?.idx === realIdx ? sidebarQueueDropPos.edge : null;

                  return (
                    <div
                      data-testid={`sidebar-queue-item-${track.id}`}
                      data-sidebar-q-idx={realIdx}
                      style={
                        isSidebarPtrDragging
                          ? {
                              opacity: 0,
                              pointerEvents: 'none',
                              transition: 'opacity 90ms ease',
                            }
                          : sidebarPointerDragShift
                            ? {
                                transform: `translate3d(0, ${sidebarShiftY}px, 0)`,
                                transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
                              }
                            : undefined
                      }
                      onDragOver={(e) => {
                        const hasExtTrack =
                          Boolean(getDraggedTrack()) ||
                          Boolean(e.dataTransfer?.types?.includes('application/x-pmusic-track')) ||
                          Boolean(e.dataTransfer?.types?.includes('application/x-pmusic-tracks'));
                        if (!hasExtTrack) return;
                        e.preventDefault();
                        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
                        const r = e.currentTarget.getBoundingClientRect();
                        const edge: 'top' | 'bottom' =
                          e.clientY - r.top < r.height * 0.5 ? 'top' : 'bottom';
                        if (
                          sidebarQueueDropPos?.idx !== realIdx ||
                          sidebarQueueDropPos?.edge !== edge
                        ) {
                          setSidebarQueueDropPos({ idx: realIdx, edge });
                        }
                        if (sidebarQueueHeaderDrop) setSidebarQueueHeaderDrop(false);
                        if (sidebarQueueEndDrop) setSidebarQueueEndDrop(false);
                      }}
                      onDragLeave={(e) => {
                        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                        if (sidebarQueueDropPos?.idx === realIdx) setSidebarQueueDropPos(null);
                      }}
                      onDrop={(e) => {
                        setSidebarQueueDropPos(null);
                        setSidebarQueueHeaderDrop(false);
                        setSidebarQueueEndDrop(false);
                        const dropped = readTracksFromDropEvent(e);
                        if (dropped.length === 0) return;
                        e.preventDefault();
                        const r = e.currentTarget.getBoundingClientRect();
                        const edge: 'top' | 'bottom' =
                          e.clientY - r.top < r.height * 0.5 ? 'top' : 'bottom';
                        const targetIdx = edge === 'top' ? realIdx : realIdx + 1;
                        if (isGuestInJam) {
                          if (!activeJamSession?.allowGuestDirectAdd) {
                            showToast('Solo el anfitrión permite añadir temas');
                            return;
                          }
                          for (const tr of dropped) {
                            void addTrackToActiveJam(tr, offset === 0 && edge === 'top');
                          }
                        } else {
                          insertTracksIntoQueueAt(dropped, targetIdx);
                          clearTrackSelection();
                        }
                      }}
                      onPointerDown={(e) => {
                        if (e.pointerType === 'mouse' && e.button !== 0) return;
                        const el = e.target as HTMLElement | null;
                        if (el?.closest('[data-queue-remove-btn="true"]')) return;
                        const rowHost = e.currentTarget;
                        const activeKey = rowKey;
                        const startX = e.clientX;
                        const startY = e.clientY;
                        let activated = false;
                        let targetIdx = realIdx;
                        let insideList = true;
                        let rowHeight = 52;
                        let scrollTopAtStart = 0;
                        let scrollHost: HTMLElement | null = null;
                        let rowMidpoints: Array<{ idx: number; midY: number; height: number }> = [];

                        const beginDrag = (curX: number, curY: number) => {
                          if (activated) return;
                          activated = true;
                          rowHost.dataset.dragActivated = '1';
                          try {
                            window.getSelection()?.removeAllRanges();
                          } catch {
                            // ignore
                          }
                          const rowRect = rowHost.getBoundingClientRect();
                          const listEl = sidebarQueueRef.current;
                          scrollHost = listEl?.closest('aside') ?? null;
                          scrollTopAtStart = scrollHost?.scrollTop ?? 0;
                          if (listEl) {
                            const nodes = Array.from(
                              listEl.querySelectorAll<HTMLElement>('[data-sidebar-q-idx]')
                            );
                            rowMidpoints = nodes
                              .map((n) => {
                                const idxVal = Number(n.dataset.sidebarQIdx);
                                const r = n.getBoundingClientRect();
                                return { idx: idxVal, midY: r.top + r.height * 0.5, height: r.height };
                              })
                              .filter((item) => Number.isFinite(item.idx) && item.idx > queueIndex)
                              .sort((a, b) => a.idx - b.idx);
                            rowHeight = rowMidpoints.find((r) => r.idx === realIdx)?.height ?? (rowRect.height || 52);
                          }
                          setSidebarPointerDragShift({
                            key: activeKey,
                            fromIdx: realIdx,
                            targetIdx: realIdx,
                            rowHeight,
                            insideList: true,
                          });
                          startFreeTrackDrag({
                            tracks: [track],
                            x: curX,
                            y: curY,
                            sourceIsQueue: true,
                            presentation: 'full-row',
                            fullRowWidth: rowRect.width > 0 ? rowRect.width : 260,
                            fullRowHeight: rowRect.height > 0 ? rowRect.height : 52,
                            anchorOffsetX: rowRect.width > 0 ? curX - rowRect.left : 28,
                            anchorOffsetY: rowRect.height > 0 ? curY - rowRect.top : 24,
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
                          const provisionalHit = hitTestTrackDropTarget(ev.clientX, ev.clientY);
                          const listEl = sidebarQueueRef.current;
                          const listRect = listEl?.getBoundingClientRect();
                          const nextInside =
                            !provisionalHit.playlistId &&
                            !provisionalHit.liked &&
                            Boolean(
                              listRect &&
                                ev.clientX >= listRect.left - 48 &&
                                ev.clientX <= listRect.right + 48 &&
                                ev.clientY >= listRect.top - 40 &&
                                ev.clientY <= listRect.bottom + 40
                            );
                          updateFreeTrackDrag(ev.clientX, ev.clientY, null, {
                            presentation: nextInside ? 'full-row' : 'compact',
                          });

                          let nextTarget = realIdx;
                          if (nextInside && rowMidpoints.length > 0) {
                            const curScrollTop = scrollHost?.scrollTop ?? 0;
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
                            setSidebarPointerDragShift({
                              key: activeKey,
                              fromIdx: realIdx,
                              targetIdx: insideList ? targetIdx : realIdx,
                              rowHeight,
                              insideList,
                            });
                          }
                        };
                        const onEnd = (ev?: PointerEvent | Event) => {
                          if (holdTimer) {
                            clearTimeout(holdTimer);
                            holdTimer = null;
                          }
                          window.removeEventListener('pointermove', onMove);
                          window.removeEventListener('pointerup', onEnd);
                          window.removeEventListener('pointercancel', onEnd);
                          if (activated) {
                            document.body.style.cursor = '';
                            setSidebarPointerDragShift(null);
                            endFreeTrackDrag();
                            const dropHit =
                              ev instanceof PointerEvent
                                ? hitTestTrackDropTarget(ev.clientX, ev.clientY)
                                : { playlistId: null, playlistName: null, liked: false };
                            if (dropHit.playlistId) {
                              void addTracksToPlaylistBatch(dropHit.playlistId, [track]);
                            } else if (dropHit.liked) {
                              void likeTrackIfNeeded(track);
                            } else if (insideList && targetIdx !== realIdx && targetIdx > queueIndex) {
                              if (isGuestInJam) {
                                const fromOff = realIdx - (queueIndex + 1);
                                const toOff = targetIdx - (queueIndex + 1);
                                const item = upNextTracks[fromOff];
                                if (item) {
                                  void modifyJamQueueAsGuest('move', item.id, Math.max(0, toOff));
                                }
                              } else {
                                moveQueueItem(realIdx, targetIdx);
                              }
                            }
                          }
                        };
                        window.addEventListener('pointermove', onMove, { passive: false });
                        window.addEventListener('pointerup', onEnd, { once: true });
                        window.addEventListener('pointercancel', onEnd, { once: true });
                      }}
                      onClickCapture={(e) => {
                        if (e.currentTarget.dataset.dragActivated === '1') {
                          e.preventDefault();
                          e.stopPropagation();
                          delete e.currentTarget.dataset.dragActivated;
                        }
                      }}
                      className={`pm-hover group/q flex w-full cursor-grab active:cursor-grabbing items-center gap-2 rounded-[8px] p-1.5 transition-colors ${
                        extDropEdge === 'top'
                          ? 'shadow-[inset_0_2px_0_0_rgba(255,255,255,0.85)] bg-white/[0.08]'
                          : extDropEdge === 'bottom'
                            ? 'shadow-[inset_0_-2px_0_0_rgba(255,255,255,0.85)] bg-white/[0.08]'
                            : ''
                      }`}
                    >
                      <button
                        type="button"
                        aria-label={`Reproducir ${track.title}`}
                        onClick={() => {
                          if (isGuestInJam) {
                            showToast('Solo el jefe de la Jam controla la reproducción');
                            return;
                          }
                          void playTrack(track, queue.slice(realIdx), undefined, 'next', {
                            preserveQueueOrder: true,
                          });
                        }}
                        className="h-9 w-9 shrink-0 overflow-hidden rounded-[6px]"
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
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (isGuestInJam) {
                              showToast('Solo el jefe de la Jam controla la reproducción');
                              return;
                            }
                            void playTrack(track, queue.slice(realIdx), undefined, 'next', {
                              preserveQueueOrder: true,
                            });
                          }}
                          className="block max-w-full truncate text-left text-[12.5px] font-medium pm-text-primary hover:underline"
                        >
                          {track.title}
                        </button>
                        <div className="flex items-center gap-1 truncate text-[11px] pm-text-tertiary">
                          <ArtistLinks
                            artists={track.artists}
                            className="flex !py-0 !leading-[1.25]"
                            linkClassName="hover:underline hover:text-[var(--pm-text-primary)]"
                          />
                          {activeJamSession?.active && track.addedBy?.displayName && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/[0.08] px-1.5 py-0.5 text-[9.5px] font-semibold pm-text-secondary">
                              <UserAvatar
                                src={track.addedBy.avatarUrl}
                                name={track.addedBy.displayName}
                                size="xs"
                                className="!h-3.5 !w-3.5 !text-[8px]"
                              />
                              <span className="max-w-[58px] truncate">
                                {track.addedBy.displayName}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        data-queue-remove-btn="true"
                        aria-label={`Quitar ${track.title} de la cola`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isGuestInJam) {
                            void modifyJamQueueAsGuest('remove', track.id);
                          } else {
                            removeQueueItem(realIdx);
                          }
                        }}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full pm-text-tertiary opacity-0 transition-opacity hover:bg-white/10 hover:text-[var(--pm-text-primary)] group-hover/q:opacity-100"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  );
                }}
              />

              <div
                onDragOver={(e) => {
                  const hasExtTrack =
                    Boolean(getDraggedTrack()) ||
                    Boolean(e.dataTransfer?.types?.includes('application/x-pmusic-track')) ||
                    Boolean(e.dataTransfer?.types?.includes('application/x-pmusic-tracks'));
                  if (!hasExtTrack) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                  setSidebarQueueEndDrop(true);
                  setSidebarQueueDropPos(null);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setSidebarQueueEndDrop(false);
                  }
                }}
                onDrop={(e) => {
                  setSidebarQueueEndDrop(false);
                  const dropped = readTracksFromDropEvent(e);
                  if (dropped.length === 0) return;
                  e.preventDefault();
                  if (isGuestInJam) {
                    for (const tr of dropped) void addTrackToActiveJam(tr, false);
                  } else {
                    insertTracksIntoQueueAt(dropped, queue.length);
                    clearTrackSelection();
                  }
                }}
                className={`rounded-[8px] px-2 py-2 text-center text-[11px] transition-colors ${
                  sidebarQueueEndDrop
                    ? 'bg-white/[0.10] ring-1 ring-inset ring-white/35 text-white font-semibold'
                    : 'text-transparent h-3'
                }`}
              >
                {sidebarQueueEndDrop ? '+ Soltar al final de la cola' : ''}
              </div>
            </div>

            {/* Infinite Queue / Autoplay Endless Scroll */}
            {!isGuestInJam && autoplayEnabled && (infiniteQueueTracks.length > 0 || isLoadingRecommendedQueue) && (
              <div
                data-testid="sidebar-infinite-queue-section"
                className="space-y-1.5 border-t border-white/[0.06] pt-2.5"
              >
                <div className="flex items-center justify-between px-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide pm-text-secondary">
                    <InfinityIcon className="h-3.5 w-3.5 opacity-75" />
                    <span>Cola infinita</span>
                  </span>
                </div>
                <VirtualizedTrackList
                  listKey="sidebar-inf-q"
                  items={infiniteQueueTracks}
                  scrollContainerRef={rightAsideRef}
                  rowHeight={52}
                  overscan={8}
                  initialChunk={16}
                  getKey={(rec) => `sb-inf-${rec.id}`}
                  className="space-y-0.5"
                  renderRow={(rec, infIdx) => {
                    const isDraggingInf = sbInfDragState?.fromIdx === infIdx;
                    const infDragDelta = isDraggingInf ? sbInfDragState.deltaY : 0;
                    const infTargetIdx = sbInfDragState
                      ? Math.max(
                          0,
                          Math.min(
                            infiniteQueueTracks.length - 1,
                            sbInfDragState.fromIdx +
                              Math.round(
                                sbInfDragState.deltaY / Math.max(36, sbInfDragState.rowHeight)
                              )
                          )
                        )
                      : null;
                    const infShiftY =
                      !isDraggingInf && sbInfDragState && infTargetIdx !== null
                        ? infIdx > sbInfDragState.fromIdx && infIdx <= infTargetIdx
                          ? -sbInfDragState.rowHeight
                          : infIdx < sbInfDragState.fromIdx && infIdx >= infTargetIdx
                            ? sbInfDragState.rowHeight
                            : 0
                        : 0;
                    return (
                    <div
                      data-testid={`sidebar-infinite-item-${rec.id}`}
                      data-sb-inf-row="true"
                      style={{
                        transform: isDraggingInf
                          ? `translate3d(0, ${infDragDelta}px, 0) scale(1.01)`
                          : infShiftY !== 0
                            ? `translate3d(0, ${infShiftY}px, 0)`
                            : undefined,
                        transition: isDraggingInf
                          ? 'none'
                          : 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
                        zIndex: isDraggingInf ? 20 : undefined,
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        openTrackMenu(rec, e.clientX, e.clientY);
                      }}
                      {...getMiddleClickQueueProps(
                        () => usePMusicStore.getState().addTracksToQueue([rec]),
                        { ignoreInteractiveChild: true }
                      )}
                      className={`pm-hover group/inf flex items-center gap-2 rounded-[8px] p-1.5 transition-colors ${
                        isDraggingInf ? 'bg-white/[0.12] shadow-md' : ''
                      }`}
                    >
                      <button
                        type="button"
                        aria-label={`Reproducir ${rec.title}`}
                        onClick={() =>
                          void playTrack(rec, [rec], undefined, 'next', {
                            preserveQueueOrder: true,
                          })
                        }
                        className="h-9 w-9 shrink-0 overflow-hidden rounded-[6px]"
                      >
                        <TrackArtwork
                          trackId={rec.id}
                          src={rec.thumbnailUrl}
                          title={rec.title}
                          artistName={rec.artists[0]?.name}
                          artistId={rec.artists[0]?.id}
                          alt={rec.title}
                          variant="list"
                          draggable={false}
                          imgClassName="pointer-events-none h-full w-full select-none object-cover"
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() =>
                            void playTrack(rec, [rec], undefined, 'next', {
                              preserveQueueOrder: true,
                            })
                          }
                          className="block max-w-full truncate text-left text-[12px] font-medium pm-text-primary hover:underline"
                        >
                          {rec.title}
                        </button>
                        <div className="truncate text-[10.5px] pm-text-tertiary">
                          {rec.artists.map((a) => a.name).join(', ')}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover/inf:opacity-100">
                        <button
                          type="button"
                          aria-label={`Añadir ${rec.title} a la cola`}
                          onClick={() => promoteRecommendedTrack(rec.id)}
                          className="flex h-6 w-6 items-center justify-center rounded-full pm-text-secondary hover:bg-white/15 hover:text-[var(--pm-text-primary)]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        {infiniteQueueTracks.length > 1 && (
                          <button
                            type="button"
                            data-testid="sidebar-infinite-drag-handle"
                            aria-label={`Reordenar ${rec.title} en cola infinita`}
                            style={{ touchAction: 'none' }}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              const rowEl = e.currentTarget.closest('[data-sb-inf-row="true"]');
                              const h = rowEl ? rowEl.getBoundingClientRect().height || 48 : 48;
                              try {
                                e.currentTarget.setPointerCapture?.(e.pointerId);
                              } catch {
                                // ignore
                              }
                              sbInfDragRef.current = {
                                fromIdx: infIdx,
                                startY: e.clientY,
                                deltaY: 0,
                                rowHeight: h,
                              };
                              setSbInfDragState({ fromIdx: infIdx, deltaY: 0, rowHeight: h });
                            }}
                            onPointerMove={(e) => {
                              const drag = sbInfDragRef.current;
                              if (!drag || drag.fromIdx !== infIdx) return;
                              const deltaY = e.clientY - drag.startY;
                              drag.deltaY = deltaY;
                              setSbInfDragState({
                                fromIdx: drag.fromIdx,
                                deltaY,
                                rowHeight: drag.rowHeight,
                              });
                            }}
                            onPointerUp={(e) => {
                              const drag = sbInfDragRef.current;
                              sbInfDragRef.current = null;
                              setSbInfDragState(null);
                              if (!drag || drag.fromIdx !== infIdx) return;
                              try {
                                e.currentTarget.releasePointerCapture?.(e.pointerId);
                              } catch {
                                // ignore
                              }
                              const shift = Math.round(
                                drag.deltaY / Math.max(36, drag.rowHeight)
                              );
                              const nextIdx = Math.max(
                                0,
                                Math.min(infiniteQueueTracks.length - 1, drag.fromIdx + shift)
                              );
                              if (nextIdx !== drag.fromIdx) {
                                moveRecommendedQueueItem(drag.fromIdx, nextIdx);
                              }
                            }}
                            onPointerCancel={() => {
                              sbInfDragRef.current = null;
                              setSbInfDragState(null);
                            }}
                            className="flex h-6 w-6 cursor-grab active:cursor-grabbing items-center justify-center rounded-full pm-text-tertiary hover:bg-white/15 hover:text-[var(--pm-text-primary)]"
                          >
                            <span aria-hidden="true" className="flex flex-col gap-[3px]">
                              <span className="block h-[1.5px] w-3 rounded-full bg-current" />
                              <span className="block h-[1.5px] w-3 rounded-full bg-current" />
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Descartar ${rec.title}`}
                          onClick={() => dismissRecommendedTrack(rec.id)}
                          className="flex h-6 w-6 items-center justify-center rounded-full pm-text-tertiary hover:bg-white/10 hover:text-[var(--pm-text-primary)]"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );}}
                />
                <div
                  ref={infiniteSentinelRef}
                  data-testid="sidebar-infinite-sentinel"
                  className="flex items-center justify-center py-2 text-[11px] pm-text-tertiary"
                >
                  {isLoadingRecommendedQueue ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      <span>Cargando más recomendaciones…</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void loadMoreRecommendedQueue()}
                      className="rounded-full px-2.5 py-1 text-[10.5px] font-medium hover:bg-white/10 hover:text-[var(--pm-text-primary)]"
                    >
                      Cargar más
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>
    );
  }
);
DesktopRightPanel.displayName = 'DesktopRightPanel';
