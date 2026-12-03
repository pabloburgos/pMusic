import { useEffect, useState } from 'react';
import { useReducedMotion, type Transition, type Variants } from 'framer-motion';
import type { AudioAnalyserData, Track } from '@pmusic/core';
import type { RecapStorySlideId, RecapSummary } from '../../lib/recap-stats.ts';
import { usePMusicStore } from '../../store/usePMusicStore.ts';
import {
  getCachedOfflineCoverUrl,
  resolveOfflineCoverUrl,
  subscribeOfflineCoverSaved,
} from '../../utils/offline-covers.ts';
import { upgradeCoverUrlToHd } from '../../utils/image-opt.ts';

export type RecapThermalTone = 'dark' | 'light';
export type RecapThermalPalette =
  | 'intro'
  | 'first-track'
  | 'minutes'
  | 'genres'
  | 'quiz'
  | 'top-track'
  | 'top-tracks'
  | 'top-artist'
  | 'top-artists'
  | 'top-albums'
  | 'timeline-habits'
  | 'personality'
  | 'playlist-cta'
  | 'summary';

export type { RecapStorySlideId };
export type RecapPrototypeSlideId = 'intro' | 'top-track' | 'final-card';

export interface RecapScreenSharedProps {
  summary: RecapSummary;
  tracksById: Record<string, Track>;
  accentColor: string;
  inkTone?: RecapThermalTone;
  beatProgress: number; // 0..1
  isPaused: boolean;
  reducedMotion: boolean;
  isOfflineSilent?: boolean;
  onNext: () => void;
  onPrev?: () => void;
}

export interface RecapQuizScreenProps extends RecapScreenSharedProps {
  onQuizAnswered?: (correct: boolean) => void;
}

export interface RecapPlaylistCtaProps extends RecapScreenSharedProps {
  onSaveTopPlaylist: () => Promise<void>;
  playlistSavedState: 'idle' | 'saving' | 'saved' | 'error';
}

export interface RecapSummaryScreenProps extends RecapScreenSharedProps {
  onExportPng: (format: 'vertical' | 'wide', action: 'download' | 'share') => Promise<void>;
  onSaveTopPlaylist: () => Promise<void>;
  onReplay: () => void;
  playlistSavedState: 'idle' | 'saving' | 'saved' | 'error';
  exportBusy?: 'vertical' | 'wide' | null;
}

export interface RecapSlideTheme {
  palette: RecapThermalPalette;
  accent: string;
  inkTone: RecapThermalTone;
  label: string;
  /** Auto-advance duration in ms; 0 pauses auto-advance (quiz / final-card) */
  durationMs: number;
}

/** Custom easing curves anchored to docs/recap-guia-visual.md & Emil Kowalski guidelines */
export const RECAP_EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const RECAP_EASE_IN_OUT = [0.77, 0, 0.175, 1] as const;
export const RECAP_EASE_DRAWER = [0.32, 0.72, 0, 1] as const;

export const RECAP_SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 360,
  damping: 30,
  mass: 0.9,
};

export const RECAP_SPRING_GENTLE: Transition = {
  type: 'spring',
  stiffness: 260,
  damping: 26,
  mass: 1,
};

type SlideCustomInput =
  | number
  | {
      direction?: number;
      reducedMotion?: boolean;
    };

function resolveSlideCustom(custom: SlideCustomInput | undefined): {
  direction: number;
  reducedMotion: boolean;
} {
  if (typeof custom === 'number') {
    return { direction: custom >= 0 ? 1 : -1, reducedMotion: false };
  }
  const dir = custom?.direction ?? 1;
  return {
    direction: dir >= 0 ? 1 : -1,
    reducedMotion: Boolean(custom?.reducedMotion),
  };
}

/**
 * Creates GPU-composited Framer Motion variants (transform + opacity only)
 * for either 9:16 story push or 16:9 wide lateral transitions.
 */
export function createRecapSlideVariants(
  layout: 'vertical' | 'wide',
  defaultReducedMotion = false
): Variants {
  const enterOffset = layout === 'wide' ? 56 : 34;
  const exitOffset = layout === 'wide' ? 44 : 26;
  const enterDuration = layout === 'wide' ? 0.28 : 0.24;
  const exitDuration = layout === 'wide' ? 0.2 : 0.18;

  return {
    initial: (custom?: SlideCustomInput) => {
      const { direction, reducedMotion } = resolveSlideCustom(custom);
      if (reducedMotion || defaultReducedMotion) {
        return { opacity: 0, transform: 'translate3d(0px, 0px, 0px)' };
      }
      return {
        opacity: 0,
        transform: `translate3d(${direction * enterOffset}px, 0px, 0px)`,
      };
    },
    animate: (custom?: SlideCustomInput) => {
      const { reducedMotion } = resolveSlideCustom(custom);
      return {
        opacity: 1,
        transform: 'translate3d(0px, 0px, 0px)',
        transition:
          reducedMotion || defaultReducedMotion
            ? { duration: 0.16, ease: RECAP_EASE_OUT }
            : { duration: enterDuration, ease: RECAP_EASE_OUT },
      };
    },
    exit: (custom?: SlideCustomInput) => {
      const { direction, reducedMotion } = resolveSlideCustom(custom);
      if (reducedMotion || defaultReducedMotion) {
        return {
          opacity: 0,
          transform: 'translate3d(0px, 0px, 0px)',
          transition: { duration: 0.14, ease: RECAP_EASE_OUT },
        };
      }
      return {
        opacity: 0,
        transform: `translate3d(${-direction * exitOffset}px, 0px, 0px)`,
        transition: { duration: exitDuration, ease: RECAP_EASE_OUT },
      };
    },
  };
}

/** Prebuilt variants for 9:16 mobile story transitions */
export const recapMobileSlideVariants: Variants = createRecapSlideVariants('vertical', false);

/** Prebuilt variants for 16:9 wide lateral transitions */
export const recapWideSlideVariants: Variants = createRecapSlideVariants('wide', false);

/** Pure 160ms opacity crossfade for reduced-motion mode */
export const recapReducedSlideVariants: Variants = createRecapSlideVariants('vertical', true);

/**
 * Staggered reading-hierarchy entrance variants (never starts from scale(0)).
 */
export const recapLevelItemVariants: Variants = {
  hidden: (reducedMotion?: boolean) =>
    reducedMotion
      ? { opacity: 0, transform: 'translate3d(0px, 0px, 0px) scale(1)' }
      : { opacity: 0, transform: 'translate3d(0px, 12px, 0px) scale(0.96)' },
  visible: (custom?: { delay?: number; reducedMotion?: boolean } | number) => {
    const delay = typeof custom === 'number' ? custom : custom?.delay ?? 0;
    const reduced = typeof custom === 'object' ? Boolean(custom?.reducedMotion) : false;
    return {
      opacity: 1,
      transform: 'translate3d(0px, 0px, 0px) scale(1)',
      transition: reduced
        ? { duration: 0.16, ease: RECAP_EASE_OUT }
        : { duration: 0.34, delay, ease: RECAP_EASE_OUT },
    };
  },
};

const SLIDE_THEME_MAP: Record<RecapStorySlideId, RecapSlideTheme> = {
  intro: {
    palette: 'intro',
    accent: '#00D4FF',
    inkTone: 'dark',
    label: 'Inicio',
    durationMs: 6200,
  },
  'first-track': {
    palette: 'first-track',
    accent: '#FF6B57',
    inkTone: 'light',
    label: 'Primera chispa',
    durationMs: 6500,
  },
  minutes: {
    palette: 'minutes',
    accent: '#FF6B2B',
    inkTone: 'light',
    label: 'Tiempo',
    durationMs: 6500,
  },
  genres: {
    palette: 'genres',
    accent: '#10E89A',
    inkTone: 'dark',
    label: 'Géneros',
    durationMs: 6500,
  },
  quiz: {
    palette: 'quiz',
    accent: '#C084FC',
    inkTone: 'dark',
    label: 'Adivina tu #1',
    durationMs: 0,
  },
  'top-track': {
    palette: 'top-track',
    accent: '#FF1F7A',
    inkTone: 'dark',
    label: 'Canción #1',
    durationMs: 7600,
  },
  'top-tracks': {
    palette: 'top-tracks',
    accent: '#EC4899',
    inkTone: 'dark',
    label: 'Top Canciones',
    durationMs: 7000,
  },
  'top-artist': {
    palette: 'top-artist',
    accent: '#FFB703',
    inkTone: 'dark',
    label: 'Artista #1',
    durationMs: 6800,
  },
  'top-artists': {
    palette: 'top-artists',
    accent: '#00E5FF',
    inkTone: 'dark',
    label: 'Top Artistas',
    durationMs: 7000,
  },
  'top-albums': {
    palette: 'top-albums',
    accent: '#E76F51',
    inkTone: 'light',
    label: 'Álbumes',
    durationMs: 6800,
  },
  'timeline-habits': {
    palette: 'timeline-habits',
    accent: '#00F59B',
    inkTone: 'dark',
    label: 'Tu ritmo',
    durationMs: 7200,
  },
  personality: {
    palette: 'personality',
    accent: '#FF3CAC',
    inkTone: 'dark',
    label: 'Personalidad',
    durationMs: 7200,
  },
  'playlist-cta': {
    palette: 'playlist-cta',
    accent: '#C8FF32',
    inkTone: 'dark',
    label: 'Tu Playlist',
    durationMs: 7000,
  },
  'final-card': {
    palette: 'summary',
    accent: '#00D4FF',
    inkTone: 'dark',
    label: 'Resumen',
    durationMs: 0,
  },
};

/** Maps a Recap story slide to its official 2D thermal palette, inkTone, accent, label and duration. */
export function getRecapSlideTheme(slideId: RecapStorySlideId): RecapSlideTheme {
  return SLIDE_THEME_MAP[slideId] ?? SLIDE_THEME_MAP.intro;
}

function readDomReducedMotionClass(): boolean {
  if (typeof document === 'undefined') return false;
  return (
    document.documentElement.classList.contains('pm-reduced-motion') ||
    document.body?.classList.contains('pm-reduced-motion') === true
  );
}

/**
 * Unified reduced-motion hook combining OS `prefers-reduced-motion`,
 * Framer Motion `useReducedMotion()`, store `reducedMotionPref`, and `html.pm-reduced-motion`.
 */
export function useRecapReducedMotion(): boolean {
  const fmReduced = Boolean(useReducedMotion());
  const storeReduced = usePMusicStore((s) => s.reducedMotionPref);
  const [domReduced, setDomReduced] = useState<boolean>(() => readDomReducedMotionClass());

  useEffect(() => {
    setDomReduced(readDomReducedMotionClass());
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
    const observer = new MutationObserver(() => {
      setDomReduced(readDomReducedMotionClass());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  return fmReduced || storeReduced || domReduced;
}

type AnalyserSource =
  | { getAnalyserData?: () => AudioAnalyserData }
  | AudioAnalyserData
  | null
  | undefined;

/**
 * Extracts a normalized 0..1 ambient musical beat pulse from the audio engine or analyser snapshot.
 * Returns 0 immediately when inactive or unavailable without throwing.
 */
export function getAmbientBeatFromAudio(audioSource: AnalyserSource, active: boolean): number {
  if (!active || !audioSource) return 0;
  try {
    const data: AudioAnalyserData | null =
      'getAnalyserData' in audioSource && typeof audioSource.getAnalyserData === 'function'
        ? audioSource.getAnalyserData()
        : 'frequencyBins' in audioSource
          ? audioSource
          : null;
    if (!data) return 0;

    const bins = data.frequencyBins;
    let bassSum = 0;
    const bassCount = Math.min(8, bins?.length ?? 0);
    for (let i = 0; i < bassCount; i++) {
      bassSum += (bins[i] ?? 0) / 255;
    }
    const bassAvg = bassCount > 0 ? bassSum / bassCount : 0;
    const rms = Number.isFinite(data.rmsLevel) ? data.rmsLevel : 0;
    const combined = bassAvg * 0.65 + Math.min(1, rms * 2.2) * 0.35;
    return Math.min(1, Math.max(0, Number(combined.toFixed(3))));
  } catch {
    return 0;
  }
}

/** Returns 1–2 uppercase initials for honest monogram cover fallbacks. */
export function getRecapInitials(label: string): string {
  const words = label
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'pM';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
}

/**
 * Resolves track artwork offline-first (in-memory blob cache -> IndexedDB -> HD remote URL),
 * updating automatically if an offline cover finishes saving in the background.
 */
export function useRecapCoverUrl(trackId?: string, rawUrl?: string | null): string | undefined {
  const cleanRaw = (rawUrl ?? '').trim();
  const upgraded = (cleanRaw ? upgradeCoverUrlToHd(cleanRaw) || cleanRaw : '') || undefined;

  const [resolved, setResolved] = useState<string | undefined>(() => {
    const cached = getCachedOfflineCoverUrl(trackId, upgraded ?? cleanRaw);
    return cached || upgraded;
  });

  useEffect(() => {
    let cancelled = false;
    const cached = getCachedOfflineCoverUrl(trackId, upgraded ?? cleanRaw);
    if (cached) {
      setResolved(cached);
      return;
    }
    setResolved(upgraded);

    if (trackId || cleanRaw) {
      void resolveOfflineCoverUrl(trackId, upgraded ?? cleanRaw).then((offlineUrl) => {
        if (!cancelled && offlineUrl) {
          setResolved(offlineUrl);
        }
      });
    }

    const unsub = subscribeOfflineCoverSaved((savedId) => {
      if (trackId && savedId === trackId) {
        const next = getCachedOfflineCoverUrl(trackId, upgraded ?? cleanRaw);
        if (next) setResolved(next);
      }
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [trackId, cleanRaw, upgraded]);

  return resolved;
}

/**
 * Formats exact listening minutes or seconds honestly without rounding 0 -> 1 min.
 */
export function formatRecapExactDuration(
  exactMinutes?: number,
  fallbackMinutes?: number,
  durationSec?: number
): string {
  if (typeof exactMinutes === 'number' && Number.isFinite(exactMinutes)) {
    if (exactMinutes >= 1) {
      return `${exactMinutes.toLocaleString('es-ES', {
        minimumFractionDigits: exactMinutes < 10 ? 1 : 0,
        maximumFractionDigits: 1,
      })} min`;
    }
    if (typeof durationSec === 'number' && durationSec > 0) {
      return `${Math.max(1, Math.round(durationSec))} s`;
    }
  }
  const mins = Math.max(0, Math.round(fallbackMinutes ?? 0));
  if (mins > 0) return `${mins.toLocaleString('es-ES')} min`;
  if (typeof durationSec === 'number' && durationSec > 0) {
    return `${Math.max(1, Math.round(durationSec))} s`;
  }
  return '0 min';
}

/** Formats exact hours with 1 decimal (e.g., "1,0 h") when >= 1 h. */
export function formatRecapExactHours(hoursExact: number): string | null {
  if (!Number.isFinite(hoursExact) || hoursExact < 1) return null;
  return `${hoursExact.toLocaleString('es-ES', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} h`;
}
