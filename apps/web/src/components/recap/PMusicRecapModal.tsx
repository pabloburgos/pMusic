import '@fontsource-variable/baloo-2';
import '@fontsource-variable/fredoka';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Track } from '@pmusic/core';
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
import { PMusicLogo } from '../PMusicLogo.tsx';
import { shareOrSaveRecapCard } from './recap-card-export.ts';
import {
  getAmbientBeatFromAudio,
  getRecapSlideTheme,
  recapMobileSlideVariants,
  recapReducedSlideVariants,
  recapWideSlideVariants,
  type RecapScreenSharedProps,
  useRecapReducedMotion,
} from './recap-motion.ts';
import { RecapStoryChrome, type RecapStorySegment } from './RecapStoryChrome.tsx';
import { RecapThermalBackdrop } from './RecapThermalBackdrop.tsx';
import { RecapFirstTrackMobile } from './screens/RecapFirstTrackMobile.tsx';
import { RecapFirstTrackWide } from './screens/RecapFirstTrackWide.tsx';
import { RecapGenresMobile } from './screens/RecapGenresMobile.tsx';
import { RecapGenresWide } from './screens/RecapGenresWide.tsx';
import { RecapIntroMobile } from './screens/RecapIntroMobile.tsx';
import { RecapIntroWide } from './screens/RecapIntroWide.tsx';
import { RecapMinutesMobile } from './screens/RecapMinutesMobile.tsx';
import { RecapMinutesWide } from './screens/RecapMinutesWide.tsx';
import { RecapPersonalityMobile } from './screens/RecapPersonalityMobile.tsx';
import { RecapPersonalityWide } from './screens/RecapPersonalityWide.tsx';
import { RecapPlaylistCtaMobile } from './screens/RecapPlaylistCtaMobile.tsx';
import { RecapPlaylistCtaWide } from './screens/RecapPlaylistCtaWide.tsx';
import { RecapQuizMobile } from './screens/RecapQuizMobile.tsx';
import { RecapQuizWide } from './screens/RecapQuizWide.tsx';
import { RecapSummaryMobile } from './screens/RecapSummaryMobile.tsx';
import { RecapSummaryWide } from './screens/RecapSummaryWide.tsx';
import { RecapTimelineHabitsMobile } from './screens/RecapTimelineHabitsMobile.tsx';
import { RecapTimelineHabitsWide } from './screens/RecapTimelineHabitsWide.tsx';
import { RecapTopAlbumsMobile } from './screens/RecapTopAlbumsMobile.tsx';
import { RecapTopAlbumsWide } from './screens/RecapTopAlbumsWide.tsx';
import { RecapTopArtistMobile } from './screens/RecapTopArtistMobile.tsx';
import { RecapTopArtistsMobile } from './screens/RecapTopArtistsMobile.tsx';
import { RecapTopArtistsWide } from './screens/RecapTopArtistsWide.tsx';
import { RecapTopArtistWide } from './screens/RecapTopArtistWide.tsx';
import { RecapTopTrackMobile } from './screens/RecapTopTrackMobile.tsx';
import { RecapTopTracksMobile } from './screens/RecapTopTracksMobile.tsx';
import { RecapTopTracksWide } from './screens/RecapTopTracksWide.tsx';
import { RecapTopTrackWide } from './screens/RecapTopTrackWide.tsx';

const QUIZ_POST_ANSWER_MS = 1900;

function isInteractiveElement(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'button, a, input, select, textarea, [role="tab"], [data-recap-interactive="true"]'
    )
  );
}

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

  const segments: readonly RecapStorySegment[] = useMemo(
    () =>
      slides.map((id) => ({
        id,
        label: getRecapSlideTheme(id).label,
      })),
    [slides]
  );

  const [activeIdx, setActiveIdx] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [manualPaused, setManualPaused] = useState(false);
  const [isHolding, setIsHolding] = useState(false);
  const [quizAnswered, setQuizAnswered] = useState(false);
  const [segmentProgress, setSegmentProgress] = useState(0);
  const [beatProgress, setBeatProgress] = useState(0);
  const [playlistSavedState, setPlaylistSavedState] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle');
  const [exportBusy, setExportBusy] = useState<'vertical' | 'wide' | null>(null);

  const safeIdx = Math.min(activeIdx, Math.max(0, slides.length - 1));
  const activeSlideId: RecapStorySlideId = slides[safeIdx] ?? 'intro';
  const activeTheme = getRecapSlideTheme(activeSlideId);
  const isPaused = manualPaused || isHolding;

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

  // Reset state cleanly when changing Recap period
  useEffect(() => {
    setActiveIdx(0);
    setDirection(1);
    setManualPaused(false);
    setIsHolding(false);
    setQuizAnswered(false);
    setSegmentProgress(0);
    setExportBusy(null);
  }, [periodKey]);

  // Detect if playlist for this Recap period already exists so we never duplicate it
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

  const goToSlide = useCallback(
    (nextIndex: number) => {
      const clamped = Math.min(Math.max(0, nextIndex), Math.max(0, slides.length - 1));
      setActiveIdx((prev) => {
        if (clamped === prev) return prev;
        setDirection(clamped > prev ? 1 : -1);
        setSegmentProgress(0);
        triggerHaptic('light');
        return clamped;
      });
    },
    [slides.length]
  );

  const goNext = useCallback(() => {
    if (!recapSummary?.hasAnyData) {
      closeRecapModal();
      return;
    }
    if (safeIdx < slides.length - 1) {
      goToSlide(safeIdx + 1);
    }
  }, [recapSummary?.hasAnyData, closeRecapModal, safeIdx, slides.length, goToSlide]);

  const goPrev = useCallback(() => {
    if (safeIdx > 0) {
      goToSlide(safeIdx - 1);
    }
  }, [safeIdx, goToSlide]);

  const handleReplay = useCallback(() => {
    setManualPaused(false);
    setIsHolding(false);
    setQuizAnswered(false);
    setDirection(-1);
    setSegmentProgress(0);
    setActiveIdx(0);
    triggerHaptic('light');
  }, []);

  const handleTogglePause = useCallback(() => {
    setManualPaused((prev) => !prev);
    triggerHaptic('light');
  }, []);

  const handleToggleMute = useCallback(() => {
    setRecapMuted(!recapMuted);
    triggerHaptic('light');
  }, [recapMuted, setRecapMuted]);

  const handleQuizAnswered = useCallback(() => {
    setQuizAnswered(true);
  }, []);

  // Contextual soundtrack preview per slide (never spoils #1 before top-track; offline-safe)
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
    lastAudioRequestRef.current = reqKey;
    if (slideTrack) {
      void enterRecapPreview(slideTrack, { silentOnOfflineMiss: true });
    }
  }, [
    wrappedModalOpen,
    recapLoading,
    recapSummary?.hasAnyData,
    periodKey,
    activeSlideId,
    slideTrack,
    enterRecapPreview,
  ]);

  // Story auto-advance timer (pauses cleanly on quiz until answered, final-card, or isPaused)
  const elapsedMsRef = useRef<number>(0);
  useEffect(() => {
    elapsedMsRef.current = 0;
    if (activeSlideId === 'final-card') {
      setSegmentProgress(1);
    } else {
      setSegmentProgress(0);
    }
  }, [activeSlideId, periodKey]);

  useEffect(() => {
    if (
      !wrappedModalOpen ||
      recapLoading ||
      !recapSummary?.hasAnyData ||
      isPaused ||
      isAppHidden
    ) {
      return;
    }

    if (activeSlideId === 'final-card') {
      setSegmentProgress(1);
      return;
    }

    if (activeSlideId === 'quiz' && !quizAnswered) {
      return;
    }

    const duration =
      activeSlideId === 'quiz' ? QUIZ_POST_ANSWER_MS : activeTheme.durationMs;
    if (!duration || duration <= 0) {
      return;
    }

    let lastTick = performance.now();
    const interval = window.setInterval(() => {
      const now = performance.now();
      const delta = Math.max(0, now - lastTick);
      lastTick = now;
      elapsedMsRef.current += delta;
      const ratio = Math.min(1, elapsedMsRef.current / duration);
      setSegmentProgress(ratio);
      if (ratio >= 1) {
        window.clearInterval(interval);
        if (safeIdx < slides.length - 1) {
          goToSlide(safeIdx + 1);
        }
      }
    }, 80);

    return () => window.clearInterval(interval);
  }, [
    wrappedModalOpen,
    recapLoading,
    recapSummary?.hasAnyData,
    isPaused,
    isAppHidden,
    activeSlideId,
    activeTheme.durationMs,
    quizAnswered,
    safeIdx,
    slides.length,
    goToSlide,
  ]);

  // Lightweight ambient beat pulse (zero idle loops; stops immediately on pause/mute/reducedMotion)
  useEffect(() => {
    const canPulse =
      wrappedModalOpen &&
      !recapLoading &&
      Boolean(recapSummary?.hasAnyData) &&
      isPlaying &&
      !isPaused &&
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
        const gentleWave = 0.16 + 0.16 * Math.abs(Math.sin(performance.now() / 420));
        setBeatProgress(Number(gentleWave.toFixed(3)));
      }
    }, 85);

    return () => window.clearInterval(timer);
  }, [
    wrappedModalOpen,
    recapLoading,
    recapSummary?.hasAnyData,
    isPlaying,
    isPaused,
    recapMuted,
    recapAudioSilent,
    reducedMotion,
    isAppHidden,
  ]);

  // Keyboard shortcuts (Esc, arrows, Space, M) + block global player hotkeys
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
      if (key === 'ArrowRight' || key === 'ArrowDown' || key === 'PageDown') {
        e.preventDefault();
        e.stopImmediatePropagation();
        goNext();
        return;
      }
      if (key === 'ArrowLeft' || key === 'ArrowUp' || key === 'PageUp') {
        e.preventDefault();
        e.stopImmediatePropagation();
        goPrev();
        return;
      }
      if (key === ' ') {
        e.stopImmediatePropagation();
        const modalEl = modalRef.current;
        const activeEl = document.activeElement;
        const focusInsideModal = Boolean(modalEl && activeEl && modalEl.contains(activeEl));
        const interactiveTarget =
          (focusInsideModal && activeEl !== modalEl && isInteractiveElement(activeEl)) ||
          (modalEl?.contains(e.target as Node | null) && isInteractiveElement(e.target));
        if (!interactiveTarget) {
          e.preventDefault();
          handleTogglePause();
        }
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
  }, [wrappedModalOpen, closeRecapModal, goNext, goPrev, handleTogglePause, handleToggleMute]);

  // Mobile 9:16 touch / pointer gestures (tap 30%/70%, hold >180ms pause & dim, swipe horiz, swipe down close)
  const stageDragRef = useRef<HTMLDivElement | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const pointerStateRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    startTime: number;
    moved: boolean;
    held: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    startTime: 0,
    moved: false,
    held: false,
  });

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearHoldTimer(), [clearHoldTimer]);

  const resetStageDragTransform = useCallback(() => {
    if (stageDragRef.current) {
      stageDragRef.current.style.transform = '';
    }
  }, []);

  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isWide) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (isInteractiveElement(e.target)) return;

      clearHoldTimer();
      pointerStateRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        startTime: performance.now(),
        moved: false,
        held: false,
      };

      holdTimerRef.current = window.setTimeout(() => {
        if (pointerStateRef.current.active && !pointerStateRef.current.moved) {
          pointerStateRef.current.held = true;
          setIsHolding(true);
        }
      }, 180);
    },
    [isWide, clearHoldTimer]
  );

  const handleStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const st = pointerStateRef.current;
      if (!st.active || st.pointerId !== e.pointerId) return;

      st.lastX = e.clientX;
      st.lastY = e.clientY;
      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;

      if (Math.hypot(dx, dy) > 10) {
        st.moved = true;
        clearHoldTimer();
      }

      if (!st.held && dy > 14 && Math.abs(dy) > Math.abs(dx) * 1.25 && stageDragRef.current) {
        const clampedY = Math.min(dy * 0.65, 180);
        stageDragRef.current.style.transform = `translate3d(0px, ${clampedY.toFixed(1)}px, 0px)`;
      }
    },
    [clearHoldTimer]
  );

  const handleStagePointerEnd = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
      const st = pointerStateRef.current;
      if (!st.active || st.pointerId !== e.pointerId) return;
      st.active = false;
      clearHoldTimer();
      resetStageDragTransform();

      if (st.held) {
        setIsHolding(false);
        return;
      }
      if (cancelled) return;

      const dx = st.lastX - st.startX;
      const dy = st.lastY - st.startY;
      const dt = Math.max(1, performance.now() - st.startTime);

      if ((dy > 90 || (dy > 52 && dy / dt > 0.45)) && Math.abs(dy) > Math.abs(dx) * 1.2) {
        closeRecapModal();
        return;
      }

      if (
        (Math.abs(dx) > 48 || (Math.abs(dx) > 26 && Math.abs(dx) / dt > 0.35)) &&
        Math.abs(dx) > Math.abs(dy)
      ) {
        if (dx < 0) goNext();
        else goPrev();
        return;
      }

      if (Math.abs(dx) < 14 && Math.abs(dy) < 14 && dt < 280) {
        const rect = e.currentTarget.getBoundingClientRect();
        const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
        if (relX <= 0.3) goPrev();
        else goNext();
      }
    },
    [clearHoldTimer, resetStageDragTransform, closeRecapModal, goNext, goPrev]
  );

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

  const nowPlayingBadge = useMemo(() => {
    if (recapAudioSilent || !recapSummary?.hasAnyData) return null;
    const activeTrack =
      currentTrack?.id && slideTrack && currentTrack.id === slideTrack.id
        ? currentTrack
        : slideTrack ?? (currentTrack?.id ? currentTrack : null);
    if (!activeTrack?.id) return null;
    return {
      title: activeTrack.title,
      artist:
        activeTrack.artists?.map((a) => a.name).filter(Boolean).join(', ') || 'pMusic',
    };
  }, [recapAudioSilent, recapSummary?.hasAnyData, currentTrack, slideTrack]);

  const slideVariants = reducedMotion
    ? recapReducedSlideVariants
    : isWide
      ? recapWideSlideVariants
      : recapMobileSlideVariants;

  const renderScreenContent = (summary: RecapSummary): React.ReactNode => {
    const shared: RecapScreenSharedProps = {
      summary,
      tracksById,
      accentColor: activeTheme.accent,
      inkTone: activeTheme.inkTone,
      beatProgress,
      isPaused,
      reducedMotion,
      isOfflineSilent: recapAudioSilent,
      onNext: goNext,
      onPrev: safeIdx > 0 ? goPrev : undefined,
    };

    const renderInner = (): React.ReactNode => {
      switch (activeSlideId) {
        case 'intro':
          return isWide ? <RecapIntroWide {...shared} /> : <RecapIntroMobile {...shared} />;
        case 'first-track':
          return isWide ? (
            <RecapFirstTrackWide {...shared} />
          ) : (
            <RecapFirstTrackMobile {...shared} />
          );
        case 'minutes':
          return isWide ? <RecapMinutesWide {...shared} /> : <RecapMinutesMobile {...shared} />;
        case 'genres':
          return isWide ? <RecapGenresWide {...shared} /> : <RecapGenresMobile {...shared} />;
        case 'quiz':
          return isWide ? (
            <RecapQuizWide {...shared} onQuizAnswered={handleQuizAnswered} />
          ) : (
            <RecapQuizMobile {...shared} onQuizAnswered={handleQuizAnswered} />
          );
        case 'top-track':
          return isWide ? (
            <RecapTopTrackWide {...shared} />
          ) : (
            <RecapTopTrackMobile {...shared} />
          );
        case 'top-tracks':
          return isWide ? (
            <RecapTopTracksWide {...shared} />
          ) : (
            <RecapTopTracksMobile {...shared} />
          );
        case 'top-artist':
          return isWide ? (
            <RecapTopArtistWide {...shared} />
          ) : (
            <RecapTopArtistMobile {...shared} />
          );
        case 'top-artists':
          return isWide ? (
            <RecapTopArtistsWide {...shared} />
          ) : (
            <RecapTopArtistsMobile {...shared} />
          );
        case 'top-albums':
          return isWide ? (
            <RecapTopAlbumsWide {...shared} />
          ) : (
            <RecapTopAlbumsMobile {...shared} />
          );
        case 'timeline-habits':
          return isWide ? (
            <RecapTimelineHabitsWide {...shared} />
          ) : (
            <RecapTimelineHabitsMobile {...shared} />
          );
        case 'personality':
          return isWide ? (
            <RecapPersonalityWide {...shared} />
          ) : (
            <RecapPersonalityMobile {...shared} />
          );
        case 'playlist-cta':
          return isWide ? (
            <RecapPlaylistCtaWide
              {...shared}
              onSaveTopPlaylist={handleSaveTopPlaylist}
              playlistSavedState={playlistSavedState}
            />
          ) : (
            <RecapPlaylistCtaMobile
              {...shared}
              onSaveTopPlaylist={handleSaveTopPlaylist}
              playlistSavedState={playlistSavedState}
            />
          );
        case 'final-card':
        default:
          return isWide ? (
            <RecapSummaryWide
              {...shared}
              onExportPng={handleExportPng}
              onSaveTopPlaylist={handleSaveTopPlaylist}
              onReplay={handleReplay}
              playlistSavedState={playlistSavedState}
              exportBusy={exportBusy}
            />
          ) : (
            <RecapSummaryMobile
              {...shared}
              onExportPng={handleExportPng}
              onSaveTopPlaylist={handleSaveTopPlaylist}
              onReplay={handleReplay}
              playlistSavedState={playlistSavedState}
              exportBusy={exportBusy}
            />
          );
      }
    };

    if (isWide) return renderInner();

    return (
      <div data-testid={`recap-screen-${activeSlideId}`} className="h-full w-full">
        {renderInner()}
      </div>
    );
  };

  return (
    <div
      ref={modalRef}
      tabIndex={-1}
      data-testid="recap-modal"
      data-recap-tone={activeTheme.inkTone}
      data-recap-paused={isPaused || reducedMotion ? 'true' : 'false'}
      className="fixed inset-0 z-[130] overflow-hidden bg-[#09081A] text-white outline-none select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`pMusic Recap ${recapSummary?.periodLabel ?? ''}`}
    >
      {/* Fondo térmico pictórico 2D full-bleed (14 mundos vibrantes, cero 3D) */}
      <RecapThermalBackdrop
        palette={activeTheme.palette}
        intensity={activeSlideId === 'top-track' ? 0.9 : 0.84}
        beatProgress={beatProgress}
        paused={isPaused}
        reducedMotion={reducedMotion}
        layout={isWide ? 'wide' : 'vertical'}
        accentColor={activeTheme.accent}
      />

      {/* Chrome de historias adaptativo ('dark' | 'light' según luminosidad del fondo) */}
      <RecapStoryChrome
        segments={segments}
        activeIndex={safeIdx}
        segmentProgress={segmentProgress}
        periodLabel={recapSummary?.periodLabel ?? String(recapPeriod.year)}
        startedFromLabel={recapSummary?.startedFromLabel}
        nowPlayingTrack={nowPlayingBadge}
        isOfflineSilent={recapAudioSilent}
        isPaused={isPaused}
        isMuted={recapMuted}
        layout={isWide ? 'wide' : 'vertical'}
        tone={activeTheme.inkTone}
        reducedMotion={reducedMotion}
        dimmed={isHolding}
        accentColor={activeTheme.accent}
        showHint={!recapLoading && Boolean(recapSummary)}
        onSelectSegment={goToSlide}
        onPrev={safeIdx > 0 ? goPrev : undefined}
        onNext={safeIdx < slides.length - 1 ? goNext : undefined}
        onTogglePause={handleTogglePause}
        onToggleMute={handleToggleMute}
        onClose={closeRecapModal}
      />

      {recapLoading || !recapSummary ? (
        <div
          data-testid="recap-loading-screen"
          className="relative z-20 flex h-full w-full flex-col items-center justify-center gap-5 px-6 text-center"
        >
          <div className="flex h-20 w-20 items-center justify-center rounded-[22px] border border-white/25 bg-[#09081A]/80">
            <PMusicLogo variant="mark" size={44} color="#FFFFFF" />
          </div>
          <p className="pm-recap-hero-font text-2xl font-extrabold text-white">
            Preparando tu Recap
          </p>
        </div>
      ) : (
        <div
          ref={stageDragRef}
          data-testid={isWide ? 'recap-stage-wide' : 'recap-stage-vertical'}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={(e) => handleStagePointerEnd(e, false)}
          onPointerCancel={(e) => handleStagePointerEnd(e, true)}
          className={`relative z-20 flex h-full w-full items-center justify-center overflow-hidden ${
            isWide ? 'pt-20 pb-16' : 'touch-none'
          }`}
        >
          <AnimatePresence mode="wait" custom={{ direction, reducedMotion }}>
            <motion.div
              key={`${periodKey}-${activeSlideId}-${isWide ? 'wide' : 'mobile'}`}
              custom={{ direction, reducedMotion }}
              variants={slideVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="flex h-full w-full items-center justify-center"
            >
              {renderScreenContent(recapSummary)}
            </motion.div>
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};
