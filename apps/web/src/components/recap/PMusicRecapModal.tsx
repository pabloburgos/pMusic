import '@fontsource-variable/baloo-2';
import '@fontsource-variable/fredoka';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ChevronRight,
  Disc3,
  Download,
  ListMusic,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Track } from '@pmusic/core';
import { useShallow } from 'zustand/react/shallow';
import { usePMusicStore } from '../../store/usePMusicStore.ts';
import {
  getTrackForRecapSlide,
  type RecapPeriod,
  type RecapRankedItem,
  type RecapSlideId,
  type RecapSummary,
} from '../../lib/recap-stats.ts';
import { MONTHS_ES } from '../../lib/wrapped-stats.ts';
import { triggerHaptic } from '../../utils/haptics.ts';
import { PMusicLogo } from '../PMusicLogo.tsx';
import { shareOrSaveRecapCard } from './recap-card-export.ts';

const SLIDE_DURATION_MS = 7500;

const SLIDE_THEMES: Record<
  RecapSlideId,
  { bg: string; accent: string; secondary: string; wipe: string }
> = {
  intro: {
    bg: 'radial-gradient(circle at 20% 18%, #7C3AED 0%, #2E1065 44%, #090612 100%)',
    accent: '#C084FC',
    secondary: '#38BDF8',
    wipe: '#7C3AED',
  },
  minutes: {
    bg: 'radial-gradient(circle at 82% 20%, #A21CAF 0%, #4C1D95 45%, #0D071B 100%)',
    accent: '#F472B6',
    secondary: '#A3E635',
    wipe: '#A21CAF',
  },
  genres: {
    bg: 'radial-gradient(circle at 18% 76%, #E11D48 0%, #7C2D12 42%, #140814 100%)',
    accent: '#FB7185',
    secondary: '#FBBF24',
    wipe: '#E11D48',
  },
  quiz: {
    bg: 'radial-gradient(circle at 78% 18%, #0284C7 0%, #1E1B4B 48%, #070A18 100%)',
    accent: '#38BDF8',
    secondary: '#C084FC',
    wipe: '#0284C7',
  },
  'top-track': {
    bg: 'radial-gradient(circle at 24% 22%, #059669 0%, #0F3D3E 46%, #061014 100%)',
    accent: '#34D399',
    secondary: '#A3E635',
    wipe: '#059669',
  },
  'top-tracks': {
    bg: 'radial-gradient(circle at 80% 78%, #9333EA 0%, #3B0764 46%, #0B0616 100%)',
    accent: '#E879F9',
    secondary: '#38BDF8',
    wipe: '#9333EA',
  },
  'top-artist': {
    bg: 'radial-gradient(circle at 22% 24%, #EA580C 0%, #7C2D12 42%, #150914 100%)',
    accent: '#FBBF24',
    secondary: '#FB7185',
    wipe: '#EA580C',
  },
  'top-artists': {
    bg: 'radial-gradient(circle at 76% 24%, #4F46E5 0%, #1E1B4B 48%, #070B1A 100%)',
    accent: '#818CF8',
    secondary: '#38BDF8',
    wipe: '#4F46E5',
  },
  'top-albums': {
    bg: 'radial-gradient(circle at 20% 76%, #BE185D 0%, #4A044E 46%, #110618 100%)',
    accent: '#F472B6',
    secondary: '#FBBF24',
    wipe: '#BE185D',
  },
  'final-card': {
    bg: 'radial-gradient(circle at 50% 15%, #6D28D9 0%, #1E1038 48%, #06060D 100%)',
    accent: '#C084FC',
    secondary: '#A3E635',
    wipe: '#6D28D9',
  },
};

const GENRE_BAR_COLORS = ['#FBBF24', '#FB7185', '#C084FC', '#38BDF8', '#34D399'] as const;

const CONFETTI_BURST = [
  { x: '-115px', y: '-90px', rot: '-40deg', w: 16, h: 8, color: '#A3E635', delay: '0ms' },
  { x: '-58px', y: '-128px', rot: '26deg', w: 11, h: 11, color: '#38BDF8', delay: '40ms' },
  { x: '108px', y: '-96px', rot: '52deg', w: 18, h: 8, color: '#FB7185', delay: '20ms' },
  { x: '62px', y: '-132px', rot: '-22deg', w: 11, h: 11, color: '#FBBF24', delay: '60ms' },
  { x: '-124px', y: '24px', rot: '110deg', w: 15, h: 8, color: '#C084FC', delay: '50ms' },
  { x: '126px', y: '20px', rot: '-92deg', w: 16, h: 8, color: '#34D399', delay: '70ms' },
  { x: '0px', y: '-138px', rot: '80deg', w: 14, h: 7, color: '#FFFFFF', delay: '30ms' },
] as const;

function getInitials(label: string): string {
  const words = label
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'pM';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
}

const CountUpNumber: React.FC<{
  value: number;
  reducedMotion: boolean;
  className?: string;
}> = ({ value, reducedMotion, className }) => {
  const [display, setDisplay] = useState(reducedMotion ? value : 0);

  useEffect(() => {
    if (reducedMotion || value <= 0) {
      setDisplay(value);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    const duration = 1100;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(value * eased));
      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [value, reducedMotion]);

  return <span className={className}>{display.toLocaleString('es-ES')}</span>;
};

const CoverThumb: React.FC<{
  src?: string;
  label: string;
  className?: string;
  round?: 'full' | 'xl' | '2xl' | '3xl';
}> = ({ src, label, className = 'h-12 w-12', round = '2xl' }) => {
  const [failed, setFailed] = useState(false);
  const roundClass =
    round === 'full'
      ? 'rounded-full'
      : round === '3xl'
        ? 'rounded-[28px]'
        : round === 'xl'
          ? 'rounded-xl'
          : 'rounded-2xl';

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={label}
        onError={() => setFailed(true)}
        className={`${className} ${roundClass} shrink-0 object-cover shadow-lg ring-1 ring-white/20`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${className} ${roundClass} flex shrink-0 items-center justify-center bg-gradient-to-br from-white/25 via-[#C084FC]/45 to-[#38BDF8]/40 font-extrabold text-white shadow-lg ring-1 ring-white/25`}
    >
      <span className="pm-recap-hero-font text-base tracking-tight">{getInitials(label)}</span>
    </div>
  );
};

const SlideGeometricBackdrop: React.FC<{
  slideId: RecapSlideId;
  accent: string;
  secondary: string;
  reducedMotion: boolean;
}> = ({ slideId, accent, secondary, reducedMotion }) => {
  const driftClass = reducedMotion ? '' : 'pm-recap-wave-drift';
  const pulseClass = reducedMotion ? '' : 'pm-recap-pulse-ring';

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* Soft top-right luminous orb */}
      <div
        className={`absolute -right-20 -top-16 h-64 w-64 rounded-full opacity-35 blur-3xl ${pulseClass}`}
        style={{ background: accent }}
      />
      {/* Soft bottom-left luminous orb */}
      <div
        className={`absolute -bottom-24 -left-20 h-72 w-72 rounded-full opacity-30 blur-3xl ${driftClass}`}
        style={{ background: secondary }}
      />

      {/* Slide-distinct kinetic 2D SVG motifs */}
      {(slideId === 'intro' || slideId === 'top-tracks' || slideId === 'final-card') && (
        <svg
          viewBox="0 0 440 860"
          fill="none"
          className={`absolute inset-0 h-full w-full opacity-25 ${driftClass}`}
          preserveAspectRatio="none"
        >
          <path
            d="M-40 180 C 110 90, 290 270, 480 150"
            stroke={accent}
            strokeWidth="22"
            strokeLinecap="round"
          />
          <path
            d="M-40 700 C 130 610, 310 790, 490 670"
            stroke={secondary}
            strokeWidth="16"
            strokeLinecap="round"
          />
        </svg>
      )}

      {(slideId === 'minutes' || slideId === 'quiz' || slideId === 'top-artist') && (
        <svg
          viewBox="0 0 440 860"
          fill="none"
          className={`absolute inset-0 h-full w-full opacity-20 ${pulseClass}`}
        >
          <circle cx="220" cy="410" r="118" stroke={accent} strokeWidth="6" />
          <circle cx="220" cy="410" r="176" stroke="#FFFFFF" strokeWidth="3" strokeDasharray="14 14" />
          <circle cx="220" cy="410" r="236" stroke={secondary} strokeWidth="4" />
        </svg>
      )}

      {(slideId === 'genres' || slideId === 'top-albums' || slideId === 'top-artists') && (
        <svg
          viewBox="0 0 440 860"
          fill="none"
          className={`absolute inset-0 h-full w-full opacity-20 ${driftClass}`}
        >
          <rect
            x="-40"
            y="120"
            width="220"
            height="54"
            rx="27"
            transform="rotate(-16 70 147)"
            fill={accent}
          />
          <rect
            x="240"
            y="660"
            width="230"
            height="62"
            rx="31"
            transform="rotate(-16 355 691)"
            fill={secondary}
          />
          <circle cx="380" cy="210" r="46" fill={secondary} fillOpacity="0.45" />
        </svg>
      )}

      {slideId === 'top-track' && (
        <svg
          viewBox="0 0 440 860"
          fill="none"
          className={`absolute inset-0 h-full w-full opacity-20 ${driftClass}`}
        >
          <path
            d="M-30 260 Q 110 170 220 260 T 470 260"
            stroke={accent}
            strokeWidth="12"
            strokeLinecap="round"
          />
          <path
            d="M-30 610 Q 110 520 220 610 T 470 610"
            stroke={secondary}
            strokeWidth="12"
            strokeLinecap="round"
          />
        </svg>
      )}
    </div>
  );
};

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
    volume,
    reducedMotionPref,
    openRecapModal,
    closeRecapModal,
    playTrack,
    toggleMute,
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
      volume: s.volume,
      reducedMotionPref: s.reducedMotionPref,
      openRecapModal: s.openRecapModal,
      closeRecapModal: s.closeRecapModal,
      playTrack: s.playTrack,
      toggleMute: s.toggleMute,
      createPlaylist: s.createPlaylist,
    }))
  );

  const slides: RecapSlideId[] = recapSummary?.eligibleSlides ?? ['intro'];
  const [slideIdx, setSlideIdx] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [isPaused, setIsPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [quizChoice, setQuizChoice] = useState<string | null>(null);
  const [playlistSavedState, setPlaylistSavedState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [exportStatus, setExportStatus] = useState<'idle' | 'busy' | 'shared' | 'downloaded'>('idle');

  const holdTimerRef = useRef<number | null>(null);
  const isHoldingRef = useRef(false);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastPlayedSlideKeyRef = useRef<string>('');

  const safeIdx = Math.min(slideIdx, Math.max(0, slides.length - 1));
  const currentSlideId: RecapSlideId = slides[safeIdx] ?? 'intro';
  const theme = SLIDE_THEMES[currentSlideId];

  // Reset slide position cleanly when period changes
  const periodKey =
    recapPeriod.mode === 'month'
      ? `m-${recapPeriod.year}-${recapPeriod.month}`
      : `y-${recapPeriod.year}`;

  useEffect(() => {
    setSlideIdx(0);
    setDirection(1);
    setProgress(0);
    setQuizChoice(null);
    setPlaylistSavedState('idle');
    setExportStatus('idle');
    lastPlayedSlideKeyRef.current = '';
  }, [periodKey]);

  const goToSlide = useCallback(
    (nextIdx: number) => {
      if (nextIdx < 0) {
        setProgress(0);
        return;
      }
      if (nextIdx >= slides.length) {
        closeRecapModal();
        return;
      }
      triggerHaptic('light');
      setDirection(nextIdx >= safeIdx ? 1 : -1);
      setSlideIdx(nextIdx);
      setProgress(0);
    },
    [slides.length, safeIdx, closeRecapModal]
  );

  const goNext = useCallback(() => goToSlide(safeIdx + 1), [goToSlide, safeIdx]);
  const goPrev = useCallback(() => goToSlide(Math.max(0, safeIdx - 1)), [goToSlide, safeIdx]);

  // Auto-advance timer (pauses on loading, manual pause, unanswered quiz, final-card, or single-slide empty state)
  const shouldPauseAutoAdvance =
    recapLoading ||
    isPaused ||
    slides.length <= 1 ||
    currentSlideId === 'final-card' ||
    (currentSlideId === 'quiz' && quizChoice === null);

  useEffect(() => {
    if (!wrappedModalOpen || shouldPauseAutoAdvance) return;

    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(100, now - lastTs);
      lastTs = now;
      setProgress((prev) => {
        const next = prev + dt / SLIDE_DURATION_MS;
        if (next >= 1) {
          window.setTimeout(() => goNext(), 0);
          return 1;
        }
        return next;
      });
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [wrappedModalOpen, shouldPauseAutoAdvance, goNext]);

  // Play the matching track for the active slide
  useEffect(() => {
    if (!wrappedModalOpen || recapLoading || !recapSummary?.hasAnyData) return;
    const targetTrack = getTrackForRecapSlide(
      currentSlideId,
      recapSummary,
      wrappedSoundtrackTracks
    );
    if (!targetTrack) return;

    const playKey = `${periodKey}:${currentSlideId}:${targetTrack.id}`;
    if (lastPlayedSlideKeyRef.current === playKey) return;
    lastPlayedSlideKeyRef.current = playKey;

    if (targetTrack.id !== currentTrack.id) {
      void playTrack(targetTrack, wrappedSoundtrackTracks);
    }
  }, [
    wrappedModalOpen,
    recapLoading,
    recapSummary,
    currentSlideId,
    wrappedSoundtrackTracks,
    periodKey,
    currentTrack.id,
    playTrack,
  ]);

  // Exclusive keyboard navigation while Recap is open
  useEffect(() => {
    if (!wrappedModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeRecapModal();
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopImmediatePropagation();
        goNext();
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopImmediatePropagation();
        goPrev();
        return;
      }
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setIsPaused((p) => !p);
        return;
      }
      if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        e.stopImmediatePropagation();
        toggleMute();
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'l', 'q', 'd', 's', 'r', '/'].includes(e.key.toLowerCase())) {
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [wrappedModalOpen, closeRecapModal, goNext, goPrev, toggleMute]);

  // Build real Track list for "Guardar como playlist" (works offline too!)
  const resolveTopTracksForPlaylist = useCallback(
    (summary: RecapSummary): Track[] => {
      const pool = new Map<string, Track>();
      for (const t of wrappedSoundtrackTracks) if (t?.id) pool.set(t.id, t);
      for (const l of likedTracks) if (l.track?.id) pool.set(l.track.id, l.track);
      for (const h of playHistory) if (h.track?.id) pool.set(h.track.id, h.track);
      for (const p of playlists) {
        for (const t of p.tracks) if (t?.id) pool.set(t.id, t);
      }
      const allPool = Array.from(pool.values());

      return summary.topTracks.slice(0, 10).map((item: RecapRankedItem): Track => {
        const hit =
          pool.get(item.key) ??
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
    [wrappedSoundtrackTracks, likedTracks, playHistory, playlists]
  );

  const handleSaveTopPlaylist = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!recapSummary || playlistSavedState !== 'idle') return;
    setPlaylistSavedState('saving');
    triggerHaptic('confirm');
    try {
      const tracksToSave = resolveTopTracksForPlaylist(recapSummary);
      await createPlaylist(
        `pMusic Recap ${recapSummary.periodLabel}`,
        `Tus canciones más escuchadas en ${recapSummary.periodLabel}`,
        tracksToSave
      );
      setPlaylistSavedState('saved');
    } catch {
      setPlaylistSavedState('idle');
    }
  };

  const handleExportCard = async (mode: 'share' | 'download', e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!recapSummary || exportStatus === 'busy') return;
    setExportStatus('busy');
    triggerHaptic('confirm');
    try {
      const res = await shareOrSaveRecapCard(recapSummary, mode);
      if (res === 'shared') setExportStatus('shared');
      else if (res === 'downloaded') setExportStatus('downloaded');
      else setExportStatus('idle');
      window.setTimeout(() => setExportStatus('idle'), 2800);
    } catch {
      setExportStatus('idle');
    }
  };

  const now = useMemo(() => new Date(), []);
  const isMonthMode = recapPeriod.mode === 'month';
  const currentMonthLabel = MONTHS_ES[now.getMonth()] ?? 'Mes';

  const switchPeriod = (nextPeriod: RecapPeriod, e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('light');
    void openRecapModal(nextPeriod);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input')) return;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    isHoldingRef.current = false;
    if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      isHoldingRef.current = true;
      setIsPaused(true);
    }, 180);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    const start = pointerStartRef.current;
    pointerStartRef.current = null;

    if (isHoldingRef.current) {
      isHoldingRef.current = false;
      setIsPaused(false);
      return;
    }

    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input') || !start) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    // Swipe down closes Recap
    if (dy > 85 && Math.abs(dy) > Math.abs(dx) * 1.3) {
      triggerHaptic('light');
      closeRecapModal();
      return;
    }
    // Horizontal swipe navigation
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      if (dx < 0) goNext();
      else goPrev();
      return;
    }

    // Tap left 32% goes back, right 68% advances (unless on final-card)
    if (recapLoading) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    if (relX < 0.32) {
      goPrev();
    } else if (currentSlideId !== 'final-card') {
      goNext();
    }
  };

  const cancelHold = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (isHoldingRef.current) {
      isHoldingRef.current = false;
      setIsPaused(false);
    }
    pointerStartRef.current = null;
  };

  if (!wrappedModalOpen) return null;

  const isMuted = volume <= 0.001;

  return (
    <div
      data-testid="pmusic-recap-modal"
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/92 p-0 backdrop-blur-2xl sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`pMusic Recap ${recapSummary?.periodLabel ?? ''}`}
    >
      <div
        className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden bg-[#080612] select-none touch-pan-x sm:h-[min(860px,93vh)] sm:max-w-[436px] sm:rounded-[38px] sm:border sm:border-white/20 sm:shadow-[0_32px_96px_rgba(0,0,0,0.88)]"
        style={{ background: theme.bg }}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={cancelHold}
      >
        <SlideGeometricBackdrop
          slideId={currentSlideId}
          accent={theme.accent}
          secondary={theme.secondary}
          reducedMotion={reducedMotionPref}
        />

        {/* Top Chrome: Segmented Story Progress + Controls */}
        <div className="relative z-30 px-4 pt-[max(0.9rem,var(--pm-safe-top,env(safe-area-inset-top)))] sm:pt-4">
          <div className="flex gap-1.5" data-testid="recap-progress-bars">
            {slides.map((id, idx) => {
              const fillPct =
                idx < safeIdx ? 100 : idx === safeIdx ? Math.round(progress * 100) : 0;
              return (
                <div
                  key={id}
                  role="button"
                  tabIndex={0}
                  aria-label={`Ir a la pantalla ${idx + 1}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    goToSlide(idx);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      goToSlide(idx);
                    }
                  }}
                  className="h-1.5 flex-1 cursor-pointer overflow-hidden rounded-full bg-white/25 transition-opacity hover:bg-white/40"
                >
                  <div
                    className="h-full rounded-full bg-white"
                    style={{ width: `${fillPct}%` }}
                  />
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            {/* Period Switcher: 2026 / Mes actual */}
            <div
              className="flex items-center gap-1 rounded-full border border-white/20 bg-black/40 p-1 backdrop-blur-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                data-testid="recap-period-year-btn"
                onClick={(e) => switchPeriod({ mode: 'year', year: now.getFullYear() }, e)}
                className={`rounded-full px-3 py-1 text-[11px] font-extrabold transition-colors ${
                  !isMonthMode
                    ? 'bg-white text-[#070709]'
                    : 'text-white/80 hover:text-white'
                }`}
              >
                {now.getFullYear()}
              </button>
              <button
                type="button"
                data-testid="recap-period-month-btn"
                onClick={(e) =>
                  switchPeriod(
                    { mode: 'month', year: now.getFullYear(), month: now.getMonth() },
                    e
                  )
                }
                className={`rounded-full px-3 py-1 text-[11px] font-extrabold transition-colors ${
                  isMonthMode
                    ? 'bg-white text-[#070709]'
                    : 'text-white/80 hover:text-white'
                }`}
              >
                {currentMonthLabel}
              </button>
            </div>

            {/* Action Buttons: Pause, Mute, Share, Close */}
            <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                aria-label={isPaused ? 'Reanudar historia' : 'Pausar historia'}
                onClick={() => setIsPaused((p) => !p)}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white backdrop-blur-xl transition-colors hover:bg-white/20"
              >
                {isPaused ? <Play className="h-3.5 w-3.5 fill-current" /> : <Pause className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                data-testid="recap-mute-btn"
                aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
                onClick={() => toggleMute()}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white backdrop-blur-xl transition-colors hover:bg-white/20"
              >
                {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
              {recapSummary?.hasAnyData && (
                <button
                  type="button"
                  data-testid="recap-top-share-btn"
                  aria-label="Compartir tarjeta de Recap"
                  onClick={(e) => void handleExportCard('share', e)}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white backdrop-blur-xl transition-colors hover:bg-white/20"
                >
                  <Share2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                data-testid="recap-close-btn"
                aria-label="Cerrar pMusic Recap"
                onClick={() => closeRecapModal()}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white backdrop-blur-xl transition-colors hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Main Animated Story Body or Instant Branded Loader */}
        <div className="relative z-20 flex flex-1 flex-col justify-center overflow-y-auto px-5 py-4 pm-no-scrollbar">
          {recapLoading || !recapSummary ? (
            <div
              data-testid="recap-loading-screen"
              className="flex flex-col items-center justify-center gap-5 text-center"
            >
              <div className="relative flex h-28 w-28 items-center justify-center rounded-[34px] border border-white/25 bg-white/12 shadow-[0_20px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl pm-recap-float-idle">
                <PMusicLogo variant="mark" size={58} color="#FFFFFF" />
              </div>
              <div>
                <p className="pm-recap-hero-font text-3xl font-extrabold tracking-tight text-white">
                  Preparando tu Recap
                </p>
                <p className="mt-1.5 text-sm font-medium text-white/75">
                  Reuniendo tus escuchas reales…
                </p>
              </div>
              <div className="h-1.5 w-44 overflow-hidden rounded-full bg-white/20">
                <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-[#C084FC] via-white to-[#38BDF8]" />
              </div>
            </div>
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${periodKey}-${currentSlideId}`}
                data-testid={`recap-slide-${currentSlideId}`}
                initial={
                  reducedMotionPref
                    ? { opacity: 1 }
                    : { opacity: 0, x: direction * 36, scale: 0.97 }
                }
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={
                  reducedMotionPref
                    ? { opacity: 0 }
                    : { opacity: 0, x: direction * -36, scale: 0.97 }
                }
                transition={{ duration: reducedMotionPref ? 0.05 : 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="flex w-full flex-col"
              >
                {/* 1. INTRO */}
                {currentSlideId === 'intro' && (
                  <div className="flex flex-col items-center text-center">
                    <motion.div
                      initial={reducedMotionPref ? false : { scale: 0.72, y: 12 }}
                      animate={{ scale: 1, y: 0 }}
                      transition={{ type: 'spring', stiffness: 360, damping: 18 }}
                      className="mb-5 flex h-24 w-24 items-center justify-center rounded-[32px] border border-white/25 bg-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.4)] backdrop-blur-xl"
                    >
                      <PMusicLogo variant="mark" size={52} color="#FFFFFF" />
                    </motion.div>
                    <span className="pm-recap-display-font rounded-full border border-white/25 bg-black/30 px-4 py-1 text-xs font-extrabold uppercase tracking-widest text-white backdrop-blur-md">
                      {recapSummary.periodLabel}
                      {recapSummary.startedFromLabel ? ` · ${recapSummary.startedFromLabel}` : ''}
                    </span>
                    <div className="mt-5 flex flex-col items-center gap-1">
                      <PMusicLogo variant="wordmark-only" size={44} color="#FFFFFF" />
                      <motion.h1
                        initial={reducedMotionPref ? false : { scale: 0.8, y: 10 }}
                        animate={{ scale: 1, y: 0 }}
                        transition={{ type: 'spring', stiffness: 320, damping: 18, delay: 0.06 }}
                        className="pm-recap-hero-font bg-gradient-to-r from-white via-[#E9D5FF] to-[#38BDF8] bg-clip-text text-[64px] font-extrabold leading-[0.95] tracking-tight text-transparent"
                      >
                        Recap
                      </motion.h1>
                    </div>

                    {recapSummary.hasAnyData ? (
                      <>
                        <p className="mt-4 max-w-[290px] text-base font-semibold leading-snug text-white/90">
                          Todo lo que sonó en tus auriculares, reunido en{' '}
                          <span className="font-extrabold text-[#A3E635]">
                            {slides.length} pantallas
                          </span>
                          .
                        </p>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            goNext();
                          }}
                          className="pm-pressable mt-8 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-extrabold text-[#070709] shadow-[0_14px_34px_rgba(0,0,0,0.45)] transition-transform hover:scale-[1.03] active:scale-95"
                        >
                          <span>Empezar historia</span>
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </>
                    ) : (
                      <div className="mt-6 rounded-[28px] border border-white/20 bg-black/35 p-5 text-center backdrop-blur-xl">
                        <p className="pm-recap-hero-font text-xl font-extrabold text-white">
                          Aún no hay escuchas en {recapSummary.periodLabel}
                        </p>
                        <p className="mt-1.5 text-xs font-medium leading-relaxed text-white/75">
                          Reproduce tus canciones favoritas (con o sin conexión) y tu pMusic Recap se llenará automáticamente con tus datos reales.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* 2. MINUTOS ESCUCHADOS */}
                {currentSlideId === 'minutes' && (
                  <div className="flex flex-col items-start text-left">
                    <span className="pm-recap-display-font rounded-full bg-white/15 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-[#A3E635]">
                      Tiempo en play
                    </span>
                    <p className="mt-4 text-lg font-bold text-white/85">
                      En {recapSummary.periodLabel} escuchaste
                    </p>
                    <div className="pm-recap-hero-font mt-1 text-[76px] font-extrabold leading-[0.92] tracking-tight text-white sm:text-[84px]">
                      <CountUpNumber
                        value={recapSummary.totalMinutes}
                        reducedMotion={reducedMotionPref}
                      />
                    </div>
                    <p className="pm-recap-hero-font text-3xl font-extrabold text-[#F472B6]">
                      minutos de música
                    </p>
                    <p className="mt-4 max-w-[320px] text-sm font-semibold leading-relaxed text-white/85">
                      {recapSummary.minutesComparison}.
                    </p>

                    <div className="mt-6 flex flex-wrap gap-2.5">
                      <div className="rounded-[22px] border border-white/20 bg-black/30 px-4 py-2.5 backdrop-blur-md">
                        <div className="pm-recap-hero-font text-2xl font-extrabold text-white">
                          {recapSummary.totalHours.toLocaleString('es-ES')} h
                        </div>
                        <div className="text-[11px] font-bold uppercase tracking-wide text-white/65">
                          Horas totales
                        </div>
                      </div>
                      <div className="rounded-[22px] border border-white/20 bg-black/30 px-4 py-2.5 backdrop-blur-md">
                        <div className="pm-recap-hero-font text-2xl font-extrabold text-[#A3E635]">
                          {recapSummary.totalPlays.toLocaleString('es-ES')}
                        </div>
                        <div className="text-[11px] font-bold uppercase tracking-wide text-white/65">
                          Escuchas
                        </div>
                      </div>
                      {recapSummary.longestStreakDays > 1 && (
                        <div className="rounded-[22px] border border-white/20 bg-black/30 px-4 py-2.5 backdrop-blur-md">
                          <div className="pm-recap-hero-font text-2xl font-extrabold text-[#38BDF8]">
                            {recapSummary.longestStreakDays} d
                          </div>
                          <div className="text-[11px] font-bold uppercase tracking-wide text-white/65">
                            Mejor racha
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 3. GÉNERO PRINCIPAL Y TOP 5 */}
                {currentSlideId === 'genres' && (
                  <div className="flex flex-col">
                    <span className="pm-recap-display-font w-fit rounded-full bg-white/15 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-[#FBBF24]">
                      Tu vibración sonora
                    </span>
                    <p className="mt-3 text-sm font-bold text-white/80">Tu género #1 fue</p>
                    <h2 className="pm-recap-hero-font mt-1 break-words text-[44px] font-extrabold leading-[1.02] tracking-tight text-white">
                      {recapSummary.topGenres[0]?.genre}
                    </h2>

                    <div className="mt-6 space-y-3">
                      {recapSummary.topGenres.slice(0, 5).map((g, idx) => {
                        const maxMin = Math.max(1, recapSummary.topGenres[0]?.minutes ?? 1);
                        const pctWidth = Math.max(16, Math.round((g.minutes / maxMin) * 100));
                        const barColor = GENRE_BAR_COLORS[idx % GENRE_BAR_COLORS.length];
                        return (
                          <motion.div
                            key={g.genre}
                            initial={reducedMotionPref ? false : { opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: reducedMotionPref ? 0 : idx * 0.08 }}
                            className="space-y-1.5"
                          >
                            <div className="flex items-baseline justify-between gap-2 text-xs font-extrabold text-white">
                              <span className="truncate">
                                #{idx + 1} {g.genre}
                              </span>
                              <span className="shrink-0 text-white/75">
                                {g.percent}% · {g.minutes} min
                              </span>
                            </div>
                            <div className="h-3.5 w-full overflow-hidden rounded-full bg-black/35">
                              <motion.div
                                initial={reducedMotionPref ? false : { width: 0 }}
                                animate={{ width: `${pctWidth}%` }}
                                transition={{
                                  duration: reducedMotionPref ? 0 : 0.65,
                                  delay: reducedMotionPref ? 0 : idx * 0.08,
                                  ease: [0.22, 1, 0.36, 1],
                                }}
                                className="h-full rounded-full"
                                style={{ backgroundColor: barColor }}
                              />
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 4. JUEGO: ADIVINA TU CANCIÓN NÚMERO 1 */}
                {currentSlideId === 'quiz' && recapSummary.quizGuessTopTrack && (
                  <div className="relative flex flex-col">
                    <span className="pm-recap-display-font w-fit rounded-full bg-white/15 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-[#38BDF8]">
                      Hora del reto
                    </span>
                    <h2 className="pm-recap-hero-font mt-3 text-[36px] font-extrabold leading-[1.06] tracking-tight text-white">
                      ¿Cuál fue tu canción #1?
                    </h2>
                    <p className="mt-1.5 text-xs font-semibold text-white/75">
                      Elige una antes de desvelar el resultado.
                    </p>

                    <div className="mt-5 space-y-2.5">
                      {recapSummary.quizGuessTopTrack.options.map((opt) => {
                        const answered = quizChoice !== null;
                        const isCorrect = opt.key === recapSummary.quizGuessTopTrack?.correctKey;
                        const isPicked = quizChoice === opt.key;
                        const stateStyle = !answered
                          ? 'border-white/20 bg-black/35 hover:bg-white/15'
                          : isCorrect
                            ? 'border-[#A3E635] bg-[#A3E635]/25'
                            : isPicked
                              ? 'border-[#FB7185] bg-[#FB7185]/25'
                              : 'border-white/10 bg-black/25 opacity-55';
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            data-testid={`recap-quiz-option-${opt.key}`}
                            disabled={answered}
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerHaptic(isCorrect ? 'confirm' : 'light');
                              setQuizChoice(opt.key);
                            }}
                            className={`pm-pressable flex w-full items-center gap-3 rounded-[24px] border p-3 text-left backdrop-blur-md transition-all ${stateStyle}`}
                          >
                            <CoverThumb src={opt.thumbnailUrl} label={opt.title} className="h-12 w-12" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-extrabold text-white">
                                {opt.title}
                              </div>
                              <div className="truncate text-xs font-semibold text-white/75">
                                {opt.subtitle}
                              </div>
                            </div>
                            {answered && isCorrect && (
                              <span className="rounded-full bg-[#A3E635] px-2.5 py-0.5 text-[11px] font-extrabold text-[#070709]">
                                #1
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {quizChoice !== null && (
                      <div className="relative mt-5 flex flex-col items-center text-center">
                        {quizChoice === recapSummary.quizGuessTopTrack.correctKey &&
                          !reducedMotionPref &&
                          CONFETTI_BURST.map((c, idx) => (
                            <span
                              key={idx}
                              aria-hidden="true"
                              className="pm-recap-confetti-pill pointer-events-none absolute left-1/2 top-0 rounded-full"
                              style={
                                {
                                  width: `${c.w}px`,
                                  height: `${c.h}px`,
                                  backgroundColor: c.color,
                                  animationDelay: c.delay,
                                  '--pm-cx': c.x,
                                  '--pm-cy': c.y,
                                  '--pm-cr': c.rot,
                                } as React.CSSProperties
                              }
                            />
                          ))}
                        <p className="pm-recap-hero-font text-xl font-extrabold text-white">
                          {quizChoice === recapSummary.quizGuessTopTrack.correctKey
                            ? '¡Clavado! Te conoces al dedillo'
                            : '¡Casi! Tu verdadera #1 te espera'}
                        </p>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            goNext();
                          }}
                          className="pm-pressable mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2 text-xs font-extrabold text-[#070709] shadow-lg"
                        >
                          <span>Descubrir mi #1</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* 5. CANCIÓN NÚMERO 1 */}
                {currentSlideId === 'top-track' && recapSummary.topTracks[0] && (
                  <div className="flex flex-col items-center text-center">
                    <span className="pm-recap-display-font rounded-full bg-white/15 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-[#A3E635]">
                      Tu canción #1
                    </span>

                    <div className="relative my-6 flex items-center justify-center">
                      {/* Rotating vinyl peeking out */}
                      <div
                        aria-hidden="true"
                        className={`absolute -right-8 flex h-44 w-44 items-center justify-center rounded-full border-4 border-white/15 bg-gradient-to-br from-[#18181b] via-[#09090b] to-[#27272a] shadow-2xl ${
                          reducedMotionPref ? '' : 'pm-recap-vinyl-spin'
                        }`}
                      >
                        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#34D399]/80">
                          <Disc3 className="h-6 w-6 text-[#070709]" />
                        </div>
                      </div>
                      <div className="relative z-10 -ml-6">
                        <CoverThumb
                          src={recapSummary.topTracks[0].thumbnailUrl}
                          label={recapSummary.topTracks[0].title}
                          className="h-48 w-48"
                          round="3xl"
                        />
                      </div>
                    </div>

                    <h2 className="pm-recap-hero-font line-clamp-2 max-w-[340px] text-[36px] font-extrabold leading-[1.06] tracking-tight text-white">
                      {recapSummary.topTracks[0].title}
                    </h2>
                    <p className="mt-1.5 max-w-[320px] truncate text-base font-bold text-[#34D399]">
                      {recapSummary.topTracks[0].subtitle}
                    </p>

                    <div className="mt-5 flex items-center gap-2.5">
                      <span className="rounded-full border border-white/20 bg-black/35 px-4 py-1.5 text-xs font-extrabold text-white backdrop-blur-md">
                        {recapSummary.topTracks[0].plays} reproducciones
                      </span>
                      <span className="rounded-full border border-white/20 bg-black/35 px-4 py-1.5 text-xs font-extrabold text-[#A3E635] backdrop-blur-md">
                        {recapSummary.topTracks[0].minutes} min
                      </span>
                    </div>
                  </div>
                )}

                {/* 6. TOP 5 CANCIONES + GUARDAR PLAYLIST */}
                {currentSlideId === 'top-tracks' && (
                  <div className="flex flex-col">
                    <span className="pm-recap-display-font w-fit rounded-full bg-white/15 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-[#E879F9]">
                      En bucle total
                    </span>
                    <h2 className="pm-recap-hero-font mt-2 text-[34px] font-extrabold leading-tight tracking-tight text-white">
                      Tu Top 5 canciones
                    </h2>

                    <div className="mt-4 space-y-2.5">
                      {recapSummary.topTracks.slice(0, 5).map((t, idx) => (
                        <motion.div
                          key={t.key}
                          initial={reducedMotionPref ? false : { opacity: 0, x: -20 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: reducedMotionPref ? 0 : idx * 0.08 }}
                          className="flex items-center gap-3 rounded-[22px] border border-white/15 bg-black/32 px-3 py-2.5 backdrop-blur-md"
                        >
                          <span
                            className={`pm-recap-hero-font flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                              idx === 0
                                ? 'bg-[#E879F9] text-[#070709]'
                                : 'bg-white/15 text-white'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <CoverThumb src={t.thumbnailUrl} label={t.title} className="h-11 w-11" round="xl" />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-extrabold text-white">
                              {t.title}
                            </div>
                            <div className="truncate text-xs font-semibold text-white/70">
                              {t.subtitle}
                            </div>
                          </div>
                          <span className="shrink-0 rounded-full bg-white/12 px-2.5 py-1 text-[11px] font-bold text-white/90">
                            {t.plays}×
                          </span>
                        </motion.div>
                      ))}
                    </div>

                    <button
                      type="button"
                      data-testid="recap-save-playlist-btn"
                      onClick={(e) => void handleSaveTopPlaylist(e)}
                      disabled={playlistSavedState !== 'idle'}
                      className="pm-pressable mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-xs font-extrabold text-[#070709] shadow-xl transition-transform hover:scale-[1.02] disabled:opacity-90"
                    >
                      {playlistSavedState === 'saved' ? (
                        <>
                          <Check className="h-4 w-4 text-emerald-600" />
                          <span>¡Playlist guardada en tu biblioteca!</span>
                        </>
                      ) : playlistSavedState === 'saving' ? (
                        <span>Guardando playlist…</span>
                      ) : (
                        <>
                          <ListMusic className="h-4 w-4" />
                          <span>Guardar Top como playlist</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                {/* 7. ARTISTA NÚMERO 1 */}
                {currentSlideId === 'top-artist' && recapSummary.topArtists[0] && (
                  <div className="flex flex-col items-center text-center">
                    <span className="pm-recap-display-font rounded-full bg-white/15 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-[#FBBF24]">
                      Tu artista #1
                    </span>

                    <div className="my-6 rounded-full border-4 border-[#FBBF24]/70 p-1.5 shadow-[0_24px_60px_rgba(0,0,0,0.5)]">
                      <CoverThumb
                        src={recapSummary.topArtists[0].thumbnailUrl}
                        label={recapSummary.topArtists[0].title}
                        className="h-44 w-44"
                        round="full"
                      />
                    </div>

                    <h2 className="pm-recap-hero-font line-clamp-2 max-w-[340px] text-[42px] font-extrabold leading-[1.02] tracking-tight text-white">
                      {recapSummary.topArtists[0].title}
                    </h2>

                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <span className="rounded-full border border-white/20 bg-black/35 px-4 py-1.5 text-xs font-extrabold text-white backdrop-blur-md">
                        {recapSummary.topArtists[0].minutes} minutos
                      </span>
                      <span className="rounded-full border border-white/20 bg-black/35 px-4 py-1.5 text-xs font-extrabold text-[#FBBF24] backdrop-blur-md">
                        {recapSummary.topArtists[0].plays} escuchas
                      </span>
                    </div>

                    {recapSummary.topArtists[0].topTrackTitle && (
                      <p className="mt-4 max-w-[300px] truncate rounded-full bg-white/12 px-4 py-1.5 text-xs font-bold text-white/90">
                        Tema favorito: {recapSummary.topArtists[0].topTrackTitle}
                      </p>
                    )}
                  </div>
                )}

                {/* 8. TOP 5 ARTISTAS */}
                {currentSlideId === 'top-artists' && (
                  <div className="flex flex-col">
                    <span className="pm-recap-display-font w-fit rounded-full bg-white/15 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-[#38BDF8]">
                      Tu cartel soñado
                    </span>
                    <h2 className="pm-recap-hero-font mt-2 text-[34px] font-extrabold leading-tight tracking-tight text-white">
                      Tu Top 5 artistas
                    </h2>

                    <div className="mt-5 space-y-2.5">
                      {recapSummary.topArtists.slice(0, 5).map((artist, idx) => (
                        <motion.div
                          key={artist.key}
                          initial={reducedMotionPref ? false : { opacity: 0, y: 16 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: reducedMotionPref ? 0 : idx * 0.08 }}
                          className="flex items-center gap-3 rounded-[24px] border border-white/15 bg-black/32 px-3.5 py-2.5 backdrop-blur-md"
                        >
                          <span
                            className={`pm-recap-hero-font flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                              idx === 0
                                ? 'bg-[#38BDF8] text-[#070709]'
                                : 'bg-white/15 text-white'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <CoverThumb
                            src={artist.thumbnailUrl}
                            label={artist.title}
                            className="h-12 w-12"
                            round="full"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-extrabold text-white">
                              {artist.title}
                            </div>
                            <div className="truncate text-xs font-semibold text-white/70">
                              {artist.plays} escuchas · {artist.minutes} min
                            </div>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 9. ÁLBUMES MÁS ESCUCHADOS */}
                {currentSlideId === 'top-albums' && (
                  <div className="flex flex-col">
                    <span className="pm-recap-display-font w-fit rounded-full bg-white/15 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-[#FBBF24]">
                      De principio a fin
                    </span>
                    <h2 className="pm-recap-hero-font mt-2 text-[34px] font-extrabold leading-tight tracking-tight text-white">
                      Tus álbumes top
                    </h2>

                    {/* Fanned album cover stack */}
                    <div className="my-4 flex items-center justify-center">
                      <div className="relative flex h-32 items-center justify-center">
                        {recapSummary.topAlbums.slice(0, 3).map((al, i) => {
                          const offset =
                            i === 0 ? 'z-30 scale-105' : i === 1 ? '-ml-8 z-20 rotate-6 opacity-90' : '-ml-8 z-10 -rotate-6 opacity-80';
                          return (
                            <div key={al.key} className={`transition-transform ${offset}`}>
                              <CoverThumb
                                src={al.thumbnailUrl}
                                label={al.title}
                                className="h-28 w-28"
                                round="2xl"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2">
                      {recapSummary.topAlbums.slice(0, 5).map((al, idx) => (
                        <motion.div
                          key={al.key}
                          initial={reducedMotionPref ? false : { opacity: 0, x: 18 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: reducedMotionPref ? 0 : idx * 0.07 }}
                          className="flex items-center gap-3 rounded-[20px] border border-white/15 bg-black/32 px-3 py-2 backdrop-blur-md"
                        >
                          <span className="pm-recap-hero-font w-6 shrink-0 text-center text-sm font-extrabold text-[#FBBF24]">
                            #{idx + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-extrabold text-white">
                              {al.title}
                            </div>
                            <div className="truncate text-xs font-semibold text-white/70">
                              {al.subtitle}
                            </div>
                          </div>
                          <span className="shrink-0 text-xs font-extrabold text-white/85">
                            {al.minutes} min
                          </span>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 10. RESUMEN FINAL PARA COMPARTIR */}
                {currentSlideId === 'final-card' && (
                  <div className="flex flex-col">
                    {/* Visual poster preview matching 1080x1920 export */}
                    <div
                      data-testid="recap-final-poster"
                      className="rounded-[30px] border border-white/25 bg-gradient-to-br from-[#230B46]/95 via-[#0E0A1C]/95 to-[#0B2235]/95 p-4 shadow-[0_24px_60px_rgba(0,0,0,0.65)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <PMusicLogo variant="wordmark-only" size={24} color="#FFFFFF" />
                        <span className="pm-recap-display-font rounded-full bg-white/15 px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                          Recap {recapSummary.periodLabel}
                        </span>
                      </div>

                      <div className="mt-3.5 flex items-center gap-3.5">
                        <CoverThumb
                          src={
                            recapSummary.topTracks[0]?.thumbnailUrl ??
                            recapSummary.topArtists[0]?.thumbnailUrl
                          }
                          label={recapSummary.topTracks[0]?.title ?? 'pMusic'}
                          className="h-20 w-20"
                          round="2xl"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#C084FC]">
                            Minutos escuchados
                          </div>
                          <div className="pm-recap-hero-font text-3xl font-extrabold leading-none text-white">
                            {recapSummary.totalMinutes.toLocaleString('es-ES')}
                          </div>
                          <div className="mt-1 truncate text-xs font-bold text-[#38BDF8]">
                            {recapSummary.topGenres[0]?.genre ?? 'Tu sonido propio'}
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-3">
                        <div className="rounded-2xl bg-white/[0.07] p-3">
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#A3E635]">
                            Top Artistas
                          </div>
                          <ol className="mt-1.5 space-y-1 text-[11px] font-bold text-white">
                            {recapSummary.topArtists.slice(0, 5).map((a, i) => (
                              <li key={a.key} className="truncate">
                                <span className="mr-1 text-white/50">{i + 1}.</span>
                                {a.title}
                              </li>
                            ))}
                          </ol>
                        </div>
                        <div className="rounded-2xl bg-white/[0.07] p-3">
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#38BDF8]">
                            Top Canciones
                          </div>
                          <ol className="mt-1.5 space-y-1 text-[11px] font-bold text-white">
                            {recapSummary.topTracks.slice(0, 5).map((t, i) => (
                              <li key={t.key} className="truncate">
                                <span className="mr-1 text-white/50">{i + 1}.</span>
                                {t.title}
                              </li>
                            ))}
                          </ol>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5 text-[10px] font-bold text-white/65">
                        <span className="inline-flex items-center gap-1.5 text-white">
                          <PMusicLogo variant="mark" size={14} color="#C084FC" />
                          pMusic Recap
                        </span>
                        <span>
                          {recapSummary.totalPlays} escuchas · {recapSummary.uniqueArtists} artistas
                        </span>
                      </div>
                    </div>

                    {/* Share & Save PNG buttons */}
                    <div className="mt-4 flex items-center gap-2">
                      <button
                        type="button"
                        data-testid="recap-share-btn"
                        disabled={exportStatus === 'busy'}
                        onClick={(e) => void handleExportCard('share', e)}
                        className="pm-pressable inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-4 py-3 text-xs font-extrabold text-[#070709] shadow-xl transition-transform hover:scale-[1.02] disabled:opacity-70"
                      >
                        <Share2 className="h-4 w-4" />
                        <span>
                          {exportStatus === 'busy'
                            ? 'Generando…'
                            : exportStatus === 'shared'
                              ? '¡Compartido!'
                              : exportStatus === 'downloaded'
                                ? '¡Imagen guardada!'
                                : 'Compartir (1080×1920)'}
                        </span>
                      </button>
                      <button
                        type="button"
                        data-testid="recap-download-btn"
                        aria-label="Guardar imagen PNG"
                        disabled={exportStatus === 'busy'}
                        onClick={(e) => void handleExportCard('download', e)}
                        className="pm-pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25 bg-black/40 text-white backdrop-blur-md transition-colors hover:bg-white/20"
                      >
                        <Download className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Volver a ver desde el principio"
                        onClick={(e) => {
                          e.stopPropagation();
                          setQuizChoice(null);
                          goToSlide(0);
                        }}
                        className="pm-pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25 bg-black/40 text-white backdrop-blur-md transition-colors hover:bg-white/20"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </div>

        {/* Bottom Subtle Navigation Hint */}
        <div className="relative z-20 flex items-center justify-between px-5 pb-[max(1rem,var(--pm-safe-bottom,env(safe-area-inset-bottom)))] pt-1 text-[11px] font-semibold text-white/60 sm:pb-4">
          <span>
            {safeIdx + 1} / {slides.length}
          </span>
          <span>
            {currentSlideId === 'final-card'
              ? 'Desliza abajo para cerrar'
              : 'Toca para avanzar · Mantén para pausar'}
          </span>
        </div>
      </div>
    </div>
  );
};
