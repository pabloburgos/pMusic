import '@fontsource-variable/baloo-2';
import '@fontsource-variable/fredoka';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Track } from '@pmusic/core';
import { X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import {
  getEligibleRecapStorySlides,
  getTrackForRecapSlide,
  type RecapRankedItem,
  type RecapStorySlideId,
  type RecapSummary,
} from '../../lib/recap-stats.ts';
import { getLiveAnalyserData, usePMusicStore } from '../../store/usePMusicStore.ts';
import { triggerHaptic } from '../../utils/haptics.ts';
import { shareOrSaveRecapCard } from './recap-card-export.ts';
import {
  getAmbientBeatFromAudio,
  useRecapCoverUrl,
  useRecapReducedMotion,
} from './recap-motion.ts';
import { Recap2026Logo } from './Recap2026Logo.tsx';
import { RecapDesktopScroll } from './RecapDesktopScroll.tsx';
import { RecapMobileFeed } from './RecapMobileFeed.tsx';
import { RecapNoirBackdrop } from './RecapNoirBackdrop.tsx';

function hasRecapPlaylist(playlists: readonly { name: string }[], periodLabel: string): boolean {
  const expected = `pMusic Recap ${periodLabel}`.toLowerCase();
  return playlists.some((p) => p.name.trim().toLowerCase() === expected);
}

export const PMusicRecapModal: React.FC = React.memo(() => {
  const wrappedModalOpen = usePMusicStore((s) => s.wrappedModalOpen);
  if (!wrappedModalOpen) return null;
  return <PMusicRecapModalInner />;
});
PMusicRecapModal.displayName = 'PMusicRecapModal';

const PMusicRecapModalInner: React.FC = () => {
  const {
    wrappedModalOpen,
    recapLoading,
    recapSummary,
    recapPeriod,
    wrappedSoundtrackTracks,
    likedTracks,
    playHistory,
    playlists,
    currentTrack,
    isPlaying,
    isAppHidden,
    recapMuted,
    recapAudioSilent,
    closeRecapModal,
    enterRecapPreview,
    setRecapMuted,
    createPlaylist,
  } = usePMusicStore(
    useShallow((s) => ({
      wrappedModalOpen: s.wrappedModalOpen,
      recapLoading: s.recapLoading,
      recapSummary: s.recapSummary,
      recapPeriod: s.recapPeriod,
      wrappedSoundtrackTracks: s.wrappedSoundtrackTracks,
      likedTracks: s.likedTracks,
      playHistory: s.playHistory,
      playlists: s.playlists,
      currentTrack: s.currentTrack,
      isPlaying: s.isPlaying,
      isAppHidden: s.isAppHidden,
      recapMuted: s.recapMuted,
      recapAudioSilent: s.recapAudioSilent,
      closeRecapModal: s.closeRecapModal,
      enterRecapPreview: s.enterRecapPreview,
      setRecapMuted: s.setRecapMuted,
      createPlaylist: s.createPlaylist,
    }))
  );

  const modalRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = modalRef.current;
    if (!el) return;
    const prevActive = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    el.focus({ preventScroll: true });
    return () => {
      if (prevActive && prevActive.isConnected && !document.body.contains(el)) {
        prevActive.focus({ preventScroll: true });
      }
    };
  }, []);

  const reducedMotion = useRecapReducedMotion();

  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isWide = viewport.w >= 768 && viewport.w >= viewport.h;

  const slides: readonly RecapStorySlideId[] = useMemo(() => {
    if (!recapSummary) return ['intro'];
    return getEligibleRecapStorySlides(recapSummary);
  }, [recapSummary]);

  const [activeSlideId, setActiveSlideId] = useState<RecapStorySlideId>('intro');
  const [beatProgress, setBeatProgress] = useState(0);
  const [playlistSavedState, setPlaylistSavedState] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle');
  const [exportBusy, setExportBusy] = useState<'vertical' | 'wide' | null>(null);

  const periodKey =
    recapPeriod.mode === 'month'
      ? `m-${recapPeriod.year}-${recapPeriod.month}`
      : `y-${recapPeriod.year}`;

  const tracksById = useMemo<Record<string, Track>>(() => {
    const map: Record<string, Track> = {};
    for (const t of wrappedSoundtrackTracks) {
      if (t?.id) map[t.id] = t;
    }
    for (const l of likedTracks) {
      if (l.track?.id && !map[l.track.id]) map[l.track.id] = l.track;
    }
    for (const h of playHistory) {
      if (h.track?.id && !map[h.track.id]) map[h.track.id] = h.track;
    }
    for (const p of playlists) {
      for (const t of p.tracks) {
        if (t?.id && !map[t.id]) map[t.id] = t;
      }
    }
    return map;
  }, [wrappedSoundtrackTracks, likedTracks, playHistory, playlists]);

  useEffect(() => {
    setActiveSlideId('intro');
    setExportBusy(null);
  }, [periodKey]);

  useEffect(() => {
    if (!recapSummary) {
      setPlaylistSavedState('idle');
      return;
    }
    const alreadyExists = hasRecapPlaylist(playlists, recapSummary.periodLabel);
    setPlaylistSavedState((prev) => {
      if (alreadyExists) return 'saved';
      return prev === 'saving' ? prev : 'idle';
    });
  }, [recapSummary, playlists]);

  const handleToggleMute = useCallback(() => {
    setRecapMuted(!recapMuted);
    triggerHaptic('light');
  }, [recapMuted, setRecapMuted]);

  const handleActiveSlideChange = useCallback((slideId: RecapStorySlideId) => {
    setActiveSlideId((prev) => (prev === slideId ? prev : slideId));
  }, []);

  // Banda sonora contextual según la sección visible (nunca revela la #1 antes de tiempo; offline-safe)
  const slideTrack = useMemo(() => {
    if (!recapSummary?.hasAnyData) return null;
    return getTrackForRecapSlide(activeSlideId, recapSummary, wrappedSoundtrackTracks);
  }, [activeSlideId, recapSummary, wrappedSoundtrackTracks]);

  const lastAudioRequestRef = useRef<string>('');
  useEffect(() => {
    if (!wrappedModalOpen || recapLoading || !recapSummary?.hasAnyData) {
      lastAudioRequestRef.current = '';
      return;
    }
    const reqKey = `${periodKey}::${activeSlideId}::${slideTrack?.id ?? 'none'}`;
    if (lastAudioRequestRef.current === reqKey) return;
    if (!slideTrack) {
      lastAudioRequestRef.current = reqKey;
      return;
    }
    // En escritorio con scroll continuo esperamos ~220ms al cruzar secciones para disparar crossfade fluido
    const delayMs = isWide && lastAudioRequestRef.current !== '' ? 220 : 0;
    const t = window.setTimeout(() => {
      lastAudioRequestRef.current = reqKey;
      void enterRecapPreview(slideTrack, { silentOnOfflineMiss: true, crossfade: isWide });
    }, delayMs);
    return () => window.clearTimeout(t);
  }, [
    wrappedModalOpen,
    recapLoading,
    recapSummary?.hasAnyData,
    periodKey,
    activeSlideId,
    slideTrack,
    isWide,
    enterRecapPreview,
  ]);

  // En móvil anima espectro cada ~120ms; en escritorio evitamos re-renders continuos para mantener scroll 60fps
  useEffect(() => {
    const canPulse =
      wrappedModalOpen &&
      !isWide &&
      !recapLoading &&
      Boolean(recapSummary?.hasAnyData) &&
      isPlaying &&
      !recapMuted &&
      !recapAudioSilent &&
      !reducedMotion &&
      !isAppHidden;

    if (!canPulse) {
      setBeatProgress(0);
      return;
    }

    const timer = window.setInterval(() => {
      const realBeat = getAmbientBeatFromAudio(getLiveAnalyserData(), true);
      if (realBeat > 0.01) {
        setBeatProgress(realBeat);
      } else {
        const gentleWave = 0.16 + 0.14 * Math.abs(Math.sin(performance.now() / 440));
        setBeatProgress(Number(gentleWave.toFixed(3)));
      }
    }, 120);

    return () => window.clearInterval(timer);
  }, [
    wrappedModalOpen,
    isWide,
    recapLoading,
    recapSummary?.hasAnyData,
    isPlaying,
    recapMuted,
    recapAudioSilent,
    reducedMotion,
    isAppHidden,
  ]);

  // Atajos Escape (cerrar) y M (silenciar), aislando los atajos globales del reproductor
  useEffect(() => {
    if (!wrappedModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      const key = e.key;
      const lower = key.toLowerCase();

      if (key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeRecapModal();
        return;
      }
      if (lower === 'm') {
        e.preventDefault();
        e.stopImmediatePropagation();
        handleToggleMute();
        return;
      }
      if (['l', 'q', 'd', 's', 'r', '/'].includes(lower)) {
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [wrappedModalOpen, closeRecapModal, handleToggleMute]);

  const resolveTopTracksForPlaylist = useCallback(
    (summary: RecapSummary): Track[] => {
      const allPool = Object.values(tracksById);
      return summary.topTracks.slice(0, 10).map((item: RecapRankedItem): Track => {
        const hit =
          tracksById[item.key] ??
          allPool.find(
            (t) => t.title.trim().toLowerCase() === item.title.trim().toLowerCase()
          );
        if (hit) return hit;
        return {
          id: item.key,
          title: item.title,
          artists: [{ id: `recap_ar_${item.key}`, name: item.subtitle || 'Artista' }],
          durationSec: Math.max(60, Math.round((item.minutes * 60) / Math.max(1, item.plays))),
          thumbnailUrl: item.thumbnailUrl || '',
          thumbnailHighUrl: item.thumbnailUrl,
          source: 'youtube',
        };
      });
    },
    [tracksById]
  );

  const handleSaveTopPlaylist = useCallback(async () => {
    if (!recapSummary || playlistSavedState === 'saving' || playlistSavedState === 'saved') {
      return;
    }
    if (hasRecapPlaylist(playlists, recapSummary.periodLabel)) {
      setPlaylistSavedState('saved');
      return;
    }

    setPlaylistSavedState('saving');
    triggerHaptic('confirm');
    try {
      const tracks = resolveTopTracksForPlaylist(recapSummary);
      await createPlaylist(
        `pMusic Recap ${recapSummary.periodLabel}`,
        `Tus canciones más escuchadas en ${recapSummary.periodLabel}`,
        tracks
      );
      setPlaylistSavedState('saved');
    } catch {
      setPlaylistSavedState('error');
    }
  }, [recapSummary, playlistSavedState, playlists, resolveTopTracksForPlaylist, createPlaylist]);

  const handleExportPng = useCallback(
    async (format: 'vertical' | 'wide', action: 'download' | 'share') => {
      if (!recapSummary || exportBusy !== null) return;
      setExportBusy(format);
      triggerHaptic('confirm');
      try {
        await shareOrSaveRecapCard(recapSummary, action, { format });
      } finally {
        setExportBusy(null);
      }
    },
    [recapSummary, exportBusy]
  );

  const activePaintSource = useMemo(() => {
    if (activeSlideId === 'top-track' || activeSlideId === 'final-card') {
      return {
        id: recapSummary?.topTracks[0]?.key,
        url: recapSummary?.topTracks[0]?.thumbnailUrl,
      };
    }
    if (activeSlideId === 'top-artist') {
      return {
        id: recapSummary?.topArtists[0]?.key,
        url: recapSummary?.topArtists[0]?.thumbnailUrl,
      };
    }
    const fallback = slideTrack ?? (currentTrack?.id ? currentTrack : null);
    return {
      id: fallback?.id,
      url: fallback?.thumbnailHighUrl || fallback?.thumbnailUrl || recapSummary?.topTracks[1]?.thumbnailUrl,
    };
  }, [activeSlideId, recapSummary, slideTrack, currentTrack]);

  const resolvedPaintCoverUrl = useRecapCoverUrl(activePaintSource.id, activePaintSource.url);

  return (
    <div
      ref={modalRef}
      tabIndex={-1}
      data-testid="recap-modal"
      data-recap-reduced={reducedMotion ? 'true' : 'false'}
      className="fixed inset-0 z-[130] overflow-hidden bg-[#050507] text-white outline-none select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`pMusic Recap ${recapSummary?.periodLabel ?? ''}`}
    >
      {/* Fondo oscuro con focos blancos/plata y aura NowPlaying "paint" reactiva */}
      <RecapNoirBackdrop
        activeSlideId={activeSlideId}
        activeCoverUrl={resolvedPaintCoverUrl}
        isPlaying={isPlaying && !recapMuted && !recapAudioSilent}
        reducedMotion={reducedMotion}
        layout={isWide ? 'wide' : 'vertical'}
      />

      {recapLoading || !recapSummary ? (
        <div
          data-testid="recap-loading-screen"
          className="relative z-20 flex h-full w-full flex-col items-center justify-center gap-6 px-6 text-center"
        >
          <button
            type="button"
            data-testid="recap-close-btn"
            onClick={closeRecapModal}
            aria-label="Cerrar Recap"
            className="fixed top-5 right-6 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white/85 backdrop-blur-md hover:border-white/30"
          >
            <X className="h-4 w-4" />
          </button>
          <Recap2026Logo variant="hero" yearLabel={String(recapPeriod.year)} />
          <p className="font-mono text-xs font-semibold tracking-[0.2em] text-white/55 uppercase">
            Preparando tu Recap
          </p>
        </div>
      ) : !recapSummary.hasAnyData ? (
        <div
          data-testid="recap-empty-screen"
          className="relative z-20 flex h-full w-full flex-col items-center justify-center gap-5 px-6 text-center"
        >
          <button
            type="button"
            data-testid="recap-close-btn"
            onClick={closeRecapModal}
            aria-label="Cerrar Recap"
            className="fixed top-5 right-6 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white/85 backdrop-blur-md hover:border-white/30"
          >
            <X className="h-4 w-4" />
          </button>
          <Recap2026Logo variant="hero" yearLabel={recapSummary.periodLabel} />
          <p className="max-w-md text-sm text-white/65">
            Aún no hay suficientes escuchas registradas en {recapSummary.periodLabel}. Reproduce tu
            música favorita en pMusic para construir este resumen.
          </p>
        </div>
      ) : isWide ? (
        <RecapDesktopScroll
          summary={recapSummary}
          slides={slides}
          reducedMotion={reducedMotion}
          isMuted={recapMuted}
          beatProgress={beatProgress}
          playlistSavedState={playlistSavedState}
          exportBusy={exportBusy}
          onActiveSlideChange={handleActiveSlideChange}
          onToggleMute={handleToggleMute}
          onClose={closeRecapModal}
          onSaveTopPlaylist={handleSaveTopPlaylist}
          onExportPng={handleExportPng}
        />
      ) : (
        <RecapMobileFeed
          summary={recapSummary}
          slides={slides}
          reducedMotion={reducedMotion}
          isMuted={recapMuted}
          beatProgress={beatProgress}
          playlistSavedState={playlistSavedState}
          exportBusy={exportBusy}
          onActiveSlideChange={handleActiveSlideChange}
          onScrollProgressChange={() => {}}
          onToggleMute={handleToggleMute}
          onClose={closeRecapModal}
          onSaveTopPlaylist={handleSaveTopPlaylist}
          onExportPng={handleExportPng}
        />
      )}
    </div>
  );
};
