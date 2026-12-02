import '@fontsource-variable/baloo-2';
import '@fontsource-variable/fredoka';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  ListMusic,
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

interface ChapterMeta {
  label: string;
  accent: string;
  glow: string;
}

const CHAPTER_META: Record<RecapSlideId, ChapterMeta> = {
  intro: {
    label: 'Intro',
    accent: '#C084FC',
    glow: 'radial-gradient(circle at 22% 24%, rgba(168,85,247,0.34) 0%, rgba(14,10,24,0) 58%)',
  },
  minutes: {
    label: 'Minutos',
    accent: '#A3E635',
    glow: 'radial-gradient(circle at 76% 26%, rgba(163,230,53,0.26) 0%, rgba(10,16,12,0) 56%)',
  },
  genres: {
    label: 'Géneros',
    accent: '#FB7185',
    glow: 'radial-gradient(circle at 20% 74%, rgba(244,63,94,0.30) 0%, rgba(20,8,12,0) 58%)',
  },
  'top-track': {
    label: 'Canción #1',
    accent: '#34D399',
    glow: 'radial-gradient(circle at 72% 30%, rgba(52,211,153,0.28) 0%, rgba(8,18,16,0) 56%)',
  },
  'top-tracks': {
    label: 'Top 5',
    accent: '#E879F9',
    glow: 'radial-gradient(circle at 24% 26%, rgba(232,121,249,0.28) 0%, rgba(18,8,24,0) 56%)',
  },
  'top-artist': {
    label: 'Artista #1',
    accent: '#FBBF24',
    glow: 'radial-gradient(circle at 74% 68%, rgba(251,191,36,0.26) 0%, rgba(20,14,8,0) 56%)',
  },
  'top-artists': {
    label: 'Artistas',
    accent: '#38BDF8',
    glow: 'radial-gradient(circle at 24% 72%, rgba(56,189,248,0.28) 0%, rgba(8,14,24,0) 56%)',
  },
  'top-albums': {
    label: 'Álbumes',
    accent: '#F472B6',
    glow: 'radial-gradient(circle at 75% 28%, rgba(244,114,182,0.28) 0%, rgba(22,8,18,0) 56%)',
  },
  'final-card': {
    label: 'Resumen',
    accent: '#A3E635',
    glow: 'radial-gradient(circle at 50% 18%, rgba(168,85,247,0.32) 0%, rgba(9,9,11,0) 60%)',
  },
};

const clamp = (x: number, min = 0, max = 1): number => Math.min(max, Math.max(min, x));
const smoothstep = (x: number): number => {
  const c = clamp(x);
  return c * c * (3 - 2 * c);
};

/**
 * scroll-world monotone linger easing: settles smoothly mid-chapter where
 * typography & artwork peak, and accelerates fluidly across chapter seams.
 */
function lingerEase(x: number, linger = 0.45): number {
  const c = clamp(x) - 0.5;
  return (1 - linger) * clamp(x) + linger * (4 * c * c * c + 0.5);
}

function getInitials(label: string): string {
  const words = label
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'pM';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
}

const CoverArt: React.FC<{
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
        className={`${className} ${roundClass} shrink-0 object-cover shadow-[0_24px_60px_rgba(0,0,0,0.55)] ring-1 ring-white/15`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${className} ${roundClass} flex shrink-0 items-center justify-center bg-gradient-to-br from-[#A855F7]/70 via-[#18181B] to-[#09090B] font-extrabold text-white shadow-xl ring-1 ring-white/15`}
    >
      <span className="pm-recap-hero-font text-lg tracking-tight">{getInitials(label)}</span>
    </div>
  );
};

interface ChapterBodyProps {
  slideId: RecapSlideId;
  summary: RecapSummary;
  slideCount: number;
  chapterIndex: number;
  /** 0..1 local scrubbed progress inside this chapter (0.5 = resting focal point) */
  localProgress: number;
  isDesktop: boolean;
  reducedMotion: boolean;
  playlistSavedState: 'idle' | 'saving' | 'saved';
  exportStatus: 'idle' | 'busy' | 'shared' | 'downloaded';
  onSaveTopPlaylist: () => void;
  onExportCard: (mode: 'share' | 'download') => void;
  onJumpToIndex: (index: number) => void;
}

const RecapChapterContent: React.FC<ChapterBodyProps> = ({
  slideId,
  summary,
  slideCount,
  chapterIndex,
  localProgress,
  isDesktop,
  reducedMotion,
  playlistSavedState,
  exportStatus,
  onSaveTopPlaylist,
  onExportCard,
  onJumpToIndex,
}) => {
  const meta = CHAPTER_META[slideId];
  const eased = reducedMotion ? 0.5 : lingerEase(localProgress, 0.45);
  // Subtle scroll-linked parallax offsets (-1..+1 around center 0.5)
  const delta = reducedMotion ? 0 : (0.5 - eased) * 2;
  const artTranslateY = Math.round(delta * (isDesktop ? 28 : 18));
  const artScale = reducedMotion ? 1 : Number((1.03 - Math.abs(delta) * 0.06).toFixed(3));
  const revealFactor = reducedMotion ? 1 : smoothstep(localProgress * 2.2);

  // 1. INTRO
  if (slideId === 'intro') {
    return (
      <div
        data-testid="recap-slide-intro"
        className="mx-auto flex w-full max-w-5xl flex-col items-center justify-center px-6 text-center"
      >
        <div
          style={{
            transform: reducedMotion ? 'none' : `translate3d(0, ${artTranslateY * 0.6}px, 0) scale(${artScale})`,
          }}
          className="flex flex-col items-center"
        >
          <span className="mb-6 text-xs font-bold uppercase tracking-[0.28em] text-white/60">
            {summary.periodLabel}
            {summary.startedFromLabel ? ` · ${summary.startedFromLabel}` : ''}
          </span>

          <div className="flex flex-col items-center gap-2 lg:flex-row lg:items-baseline lg:gap-5">
            <PMusicLogo variant="wordmark-only" size={isDesktop ? 64 : 44} color="#FFFFFF" />
            <h1 className="pm-recap-hero-font text-[64px] font-extrabold leading-[0.9] tracking-tight text-white lg:text-[96px]">
              Recap
            </h1>
          </div>

          {summary.hasAnyData ? (
            <>
              <p className="mt-5 max-w-md text-base font-medium leading-relaxed text-white/70 lg:text-lg">
                Tu año en música, sin ruido.{' '}
                <span className="font-bold text-white">
                  {summary.totalPlays.toLocaleString('es-ES')} escuchas reales
                </span>{' '}
                en {slideCount} capítulos.
              </p>

              <button
                type="button"
                onClick={() => onJumpToIndex(1)}
                className="pm-pressable mt-10 inline-flex items-center gap-2.5 rounded-full bg-white px-7 py-3.5 text-sm font-extrabold text-[#09090B] transition-transform hover:scale-[1.03] active:scale-95"
              >
                <span>Desliza para empezar</span>
                <ArrowDown className="h-4 w-4" />
              </button>
            </>
          ) : (
            <div className="mt-8 max-w-md border-t border-white/15 pt-6">
              <p className="pm-recap-hero-font text-2xl font-extrabold text-white">
                Aún no hay escuchas en {summary.periodLabel}
              </p>
              <p className="mt-2 text-sm font-medium leading-relaxed text-white/65">
                Escucha tus canciones favoritas (con o sin conexión) y tu pMusic Recap se construirá automáticamente con tus datos reales.
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 2. MINUTOS ESCUCHADOS
  if (slideId === 'minutes') {
    const scrubbedMinutes = reducedMotion
      ? summary.totalMinutes
      : Math.round(summary.totalMinutes * clamp(0.18 + revealFactor * 0.82));

    return (
      <div
        data-testid="recap-slide-minutes"
        className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-8 px-6 lg:grid-cols-12 lg:gap-12"
      >
        <div className="lg:col-span-7">
          <p
            className="text-xs font-bold uppercase tracking-[0.24em]"
            style={{ color: meta.accent }}
          >
            0{chapterIndex + 1} · Tiempo de escucha
          </p>
          <div
            style={{
              transform: reducedMotion ? 'none' : `translate3d(0, ${artTranslateY * 0.5}px, 0)`,
            }}
            className="pm-recap-hero-font mt-3 text-[82px] font-extrabold leading-[0.88] tracking-tight text-white sm:text-[104px] lg:text-[148px]"
          >
            {scrubbedMinutes.toLocaleString('es-ES')}
          </div>
          <p className="pm-recap-hero-font mt-1 text-3xl font-extrabold text-white/85 lg:text-5xl">
            minutos en {summary.periodLabel}
          </p>
        </div>

        <div className="space-y-6 border-t border-white/15 pt-6 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
          <p className="text-lg font-medium leading-relaxed text-white/80 lg:text-xl">
            {summary.minutesComparison}.
          </p>

          <div className="grid grid-cols-3 gap-4 border-t border-white/15 pt-5">
            <div>
              <div className="pm-recap-hero-font text-2xl font-extrabold text-white lg:text-3xl">
                {summary.totalHours.toLocaleString('es-ES')} h
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                Horas
              </div>
            </div>
            <div>
              <div
                className="pm-recap-hero-font text-2xl font-extrabold lg:text-3xl"
                style={{ color: meta.accent }}
              >
                {summary.totalPlays.toLocaleString('es-ES')}
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                Escuchas
              </div>
            </div>
            <div>
              <div className="pm-recap-hero-font text-2xl font-extrabold text-white lg:text-3xl">
                {Math.max(1, summary.longestStreakDays)} d
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                Racha máx.
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. GÉNERO PRINCIPAL Y TOP 5
  if (slideId === 'genres') {
    const maxMin = Math.max(1, summary.topGenres[0]?.minutes ?? 1);
    return (
      <div
        data-testid="recap-slide-genres"
        className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-8 px-6 lg:grid-cols-12 lg:gap-12"
      >
        <div className="lg:col-span-5">
          <p
            className="text-xs font-bold uppercase tracking-[0.24em]"
            style={{ color: meta.accent }}
          >
            0{chapterIndex + 1} · Tu género principal
          </p>
          <h2 className="pm-recap-hero-font mt-3 break-words text-[48px] font-extrabold leading-[0.98] tracking-tight text-white lg:text-[72px]">
            {summary.topGenres[0]?.genre}
          </h2>
          <p className="mt-3 text-sm font-medium text-white/60 lg:text-base">
            El sonido que más se repitió en tus sesiones.
          </p>
        </div>

        <div className="space-y-4 lg:col-span-7">
          {summary.topGenres.slice(0, 5).map((g, idx) => {
            const targetPct = Math.max(14, Math.round((g.minutes / maxMin) * 100));
            const barPct = reducedMotion
              ? targetPct
              : Math.round(targetPct * clamp(revealFactor * 1.15 - idx * 0.08));
            return (
              <div key={g.genre} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-sm font-bold text-white lg:text-base">
                    <span className="mr-2.5 font-mono text-xs text-white/40">0{idx + 1}</span>
                    {g.genre}
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-white/55">
                    {g.percent}% · {g.minutes} min
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full transition-[width] duration-150"
                    style={{
                      width: `${barPct}%`,
                      backgroundColor: idx === 0 ? meta.accent : 'rgba(255,255,255,0.72)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // 4. CANCIÓN NÚMERO 1
  if (slideId === 'top-track' && summary.topTracks[0]) {
    const top1 = summary.topTracks[0];
    return (
      <div
        data-testid="recap-slide-top-track"
        className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-8 px-6 lg:grid-cols-12 lg:gap-14"
      >
        <div
          className="flex justify-center lg:col-span-5 lg:justify-end"
          style={{
            transform: reducedMotion
              ? 'none'
              : `translate3d(0, ${artTranslateY}px, 0) scale(${artScale})`,
          }}
        >
          <CoverArt
            src={top1.thumbnailUrl}
            label={top1.title}
            className="h-56 w-56 sm:h-64 sm:w-64 lg:h-80 lg:w-80"
            round="3xl"
          />
        </div>

        <div className="text-center lg:col-span-7 lg:text-left">
          <p
            className="text-xs font-bold uppercase tracking-[0.24em]"
            style={{ color: meta.accent }}
          >
            0{chapterIndex + 1} · Tu canción #1
          </p>
          <h2 className="pm-recap-hero-font mt-3 line-clamp-2 text-[40px] font-extrabold leading-[1.02] tracking-tight text-white lg:text-[64px]">
            {top1.title}
          </h2>
          <p className="mt-2 truncate text-xl font-bold text-white/70 lg:text-2xl">
            {top1.subtitle}
          </p>

          <div className="mt-6 flex items-center justify-center gap-6 border-t border-white/15 pt-5 lg:justify-start">
            <div>
              <span
                className="pm-recap-hero-font text-3xl font-extrabold lg:text-4xl"
                style={{ color: meta.accent }}
              >
                {top1.plays}
              </span>
              <span className="ml-2 text-xs font-semibold uppercase tracking-wider text-white/55">
                veces
              </span>
            </div>
            <div className="h-6 w-px bg-white/15" />
            <div>
              <span className="pm-recap-hero-font text-3xl font-extrabold text-white lg:text-4xl">
                {top1.minutes}
              </span>
              <span className="ml-2 text-xs font-semibold uppercase tracking-wider text-white/55">
                minutos
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 5. TOP 5 CANCIONES + GUARDAR PLAYLIST
  if (slideId === 'top-tracks') {
    return (
      <div
        data-testid="recap-slide-top-tracks"
        className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-7 px-6 lg:grid-cols-12 lg:gap-12"
      >
        <div className="lg:col-span-5">
          <p
            className="text-xs font-bold uppercase tracking-[0.24em]"
            style={{ color: meta.accent }}
          >
            0{chapterIndex + 1} · En bucle
          </p>
          <h2 className="pm-recap-hero-font mt-2 text-[42px] font-extrabold leading-[1.02] tracking-tight text-white lg:text-[60px]">
            Top 5 canciones
          </h2>
          <p className="mt-2 text-sm font-medium text-white/60">
            Guárdalas juntas para revivir tu {summary.periodLabel} cuando quieras.
          </p>

          <button
            type="button"
            data-testid="recap-save-playlist-btn"
            onClick={onSaveTopPlaylist}
            disabled={playlistSavedState !== 'idle'}
            className="pm-pressable mt-6 inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-xs font-extrabold text-[#09090B] transition-transform hover:scale-[1.03] disabled:opacity-85 lg:text-sm"
          >
            {playlistSavedState === 'saved' ? (
              <>
                <Check className="h-4 w-4 text-emerald-600" />
                <span>Guardada en tu biblioteca</span>
              </>
            ) : playlistSavedState === 'saving' ? (
              <span>Guardando…</span>
            ) : (
              <>
                <ListMusic className="h-4 w-4" />
                <span>Guardar como playlist</span>
              </>
            )}
          </button>
        </div>

        <div className="divide-y divide-white/10 lg:col-span-7">
          {summary.topTracks.slice(0, 5).map((t, idx) => (
            <div
              key={t.key}
              className="flex items-center gap-3.5 py-3 lg:py-3.5"
              style={{
                opacity: reducedMotion ? 1 : clamp(revealFactor * 1.35 - idx * 0.1, 0.25, 1),
                transform: reducedMotion
                  ? 'none'
                  : `translate3d(0, ${Math.round((1 - clamp(revealFactor * 1.35 - idx * 0.1)) * 18)}px, 0)`,
              }}
            >
              <span
                className="pm-recap-hero-font w-7 shrink-0 text-xl font-extrabold lg:text-2xl"
                style={{ color: idx === 0 ? meta.accent : 'rgba(255,255,255,0.42)' }}
              >
                {idx + 1}
              </span>
              <CoverArt src={t.thumbnailUrl} label={t.title} className="h-11 w-11 lg:h-12 lg:w-12" round="xl" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-white lg:text-base">{t.title}</div>
                <div className="truncate text-xs font-medium text-white/55">{t.subtitle}</div>
              </div>
              <span className="shrink-0 font-mono text-xs font-bold text-white/55">{t.plays}×</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 6. ARTISTA NÚMERO 1
  if (slideId === 'top-artist' && summary.topArtists[0]) {
    const artist1 = summary.topArtists[0];
    return (
      <div
        data-testid="recap-slide-top-artist"
        className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-8 px-6 lg:grid-cols-12 lg:gap-14"
      >
        <div
          className="flex justify-center lg:col-span-5 lg:justify-end"
          style={{
            transform: reducedMotion
              ? 'none'
              : `translate3d(0, ${artTranslateY}px, 0) scale(${artScale})`,
          }}
        >
          <CoverArt
            src={artist1.thumbnailUrl}
            label={artist1.title}
            className="h-52 w-52 sm:h-60 sm:w-60 lg:h-76 lg:w-76"
            round="full"
          />
        </div>

        <div className="text-center lg:col-span-7 lg:text-left">
          <p
            className="text-xs font-bold uppercase tracking-[0.24em]"
            style={{ color: meta.accent }}
          >
            0{chapterIndex + 1} · Tu artista #1
          </p>
          <h2 className="pm-recap-hero-font mt-3 line-clamp-2 text-[44px] font-extrabold leading-[0.98] tracking-tight text-white lg:text-[72px]">
            {artist1.title}
          </h2>
          {artist1.topTrackTitle && (
            <p className="mt-2 truncate text-sm font-semibold text-white/65 lg:text-base">
              Tema más sonado: <span className="text-white">{artist1.topTrackTitle}</span>
            </p>
          )}

          <div className="mt-6 flex items-center justify-center gap-6 border-t border-white/15 pt-5 lg:justify-start">
            <div>
              <span
                className="pm-recap-hero-font text-3xl font-extrabold lg:text-4xl"
                style={{ color: meta.accent }}
              >
                {artist1.minutes}
              </span>
              <span className="ml-2 text-xs font-semibold uppercase tracking-wider text-white/55">
                minutos
              </span>
            </div>
            <div className="h-6 w-px bg-white/15" />
            <div>
              <span className="pm-recap-hero-font text-3xl font-extrabold text-white lg:text-4xl">
                {artist1.plays}
              </span>
              <span className="ml-2 text-xs font-semibold uppercase tracking-wider text-white/55">
                escuchas
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 7. TOP 5 ARTISTAS
  if (slideId === 'top-artists') {
    return (
      <div
        data-testid="recap-slide-top-artists"
        className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-7 px-6 lg:grid-cols-12 lg:gap-12"
      >
        <div className="lg:col-span-5">
          <p
            className="text-xs font-bold uppercase tracking-[0.24em]"
            style={{ color: meta.accent }}
          >
            0{chapterIndex + 1} · Tu alineación
          </p>
          <h2 className="pm-recap-hero-font mt-2 text-[42px] font-extrabold leading-[1.02] tracking-tight text-white lg:text-[60px]">
            Top 5 artistas
          </h2>
        </div>

        <div className="divide-y divide-white/10 lg:col-span-7">
          {summary.topArtists.slice(0, 5).map((a, idx) => (
            <div
              key={a.key}
              className="flex items-center gap-3.5 py-3 lg:py-3.5"
              style={{
                opacity: reducedMotion ? 1 : clamp(revealFactor * 1.35 - idx * 0.1, 0.25, 1),
                transform: reducedMotion
                  ? 'none'
                  : `translate3d(0, ${Math.round((1 - clamp(revealFactor * 1.35 - idx * 0.1)) * 18)}px, 0)`,
              }}
            >
              <span
                className="pm-recap-hero-font w-7 shrink-0 text-xl font-extrabold lg:text-2xl"
                style={{ color: idx === 0 ? meta.accent : 'rgba(255,255,255,0.42)' }}
              >
                {idx + 1}
              </span>
              <CoverArt src={a.thumbnailUrl} label={a.title} className="h-11 w-11 lg:h-12 lg:w-12" round="full" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-white lg:text-base">{a.title}</div>
                <div className="truncate text-xs font-medium text-white/55">
                  {a.plays} escuchas
                </div>
              </div>
              <span className="shrink-0 font-mono text-xs font-bold text-white/60">
                {a.minutes} min
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 8. ÁLBUMES MÁS ESCUCHADOS
  if (slideId === 'top-albums') {
    const spread = reducedMotion ? 1 : clamp(revealFactor);
    return (
      <div
        data-testid="recap-slide-top-albums"
        className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-7 px-6 lg:grid-cols-12 lg:gap-12"
      >
        <div className="flex flex-col items-center lg:col-span-5 lg:items-start">
          <p
            className="text-xs font-bold uppercase tracking-[0.24em]"
            style={{ color: meta.accent }}
          >
            0{chapterIndex + 1} · De principio a fin
          </p>
          <h2 className="pm-recap-hero-font mt-2 text-center text-[40px] font-extrabold leading-[1.02] tracking-tight text-white lg:text-left lg:text-[58px]">
            Tus álbumes top
          </h2>

          <div className="mt-6 flex items-center justify-center">
            {summary.topAlbums.slice(0, 3).map((al, i) => {
              const rot = i === 0 ? 0 : i === 1 ? 7 * spread : -7 * spread;
              return (
                <div
                  key={al.key}
                  style={{
                    transform: `rotate(${rot}deg)`,
                    marginLeft: i === 0 ? 0 : -28,
                    zIndex: 30 - i * 10,
                  }}
                >
                  <CoverArt
                    src={al.thumbnailUrl}
                    label={al.title}
                    className="h-28 w-28 lg:h-36 lg:w-36"
                    round="2xl"
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div className="divide-y divide-white/10 lg:col-span-7">
          {summary.topAlbums.slice(0, 5).map((al, idx) => (
            <div key={al.key} className="flex items-center gap-3.5 py-3">
              <span
                className="pm-recap-hero-font w-7 shrink-0 text-xl font-extrabold"
                style={{ color: idx === 0 ? meta.accent : 'rgba(255,255,255,0.42)' }}
              >
                {idx + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-white lg:text-base">{al.title}</div>
                <div className="truncate text-xs font-medium text-white/55">{al.subtitle}</div>
              </div>
              <span className="shrink-0 font-mono text-xs font-bold text-white/60">
                {al.minutes} min
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 9. RESUMEN FINAL PARA COMPARTIR (Minimalist Spotify-style Poster)
  return (
    <div
      data-testid="recap-slide-final-card"
      className="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-6 px-6 lg:grid-cols-12 lg:gap-14"
    >
      {/* Left: Exact preview of the punchy 1080x1920 Spotify-style poster */}
      <div className="flex justify-center lg:col-span-6 lg:justify-end">
        <div
          data-testid="recap-final-poster"
          className="relative w-full max-w-[330px] overflow-hidden rounded-[26px] bg-[#09090B] p-5 shadow-[0_30px_80px_rgba(0,0,0,0.75)] ring-1 ring-white/15 lg:max-w-[360px]"
        >
          {/* Top signature stripe */}
          <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-[#A855F7] to-[#A3E635]" />

          <div className="mt-2 flex justify-center">
            <CoverArt
              src={summary.topTracks[0]?.thumbnailUrl ?? summary.topArtists[0]?.thumbnailUrl}
              label={summary.topTracks[0]?.title ?? 'pMusic'}
              className="h-32 w-32 lg:h-36 lg:w-36"
              round="2xl"
            />
          </div>

          <div className="mt-5 grid grid-cols-2 gap-4">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#A3E635]">
                Top artistas
              </div>
              <ol className="mt-1.5 space-y-1 text-[11px] font-bold text-white">
                {summary.topArtists.slice(0, 5).map((a, i) => (
                  <li key={a.key} className="truncate">
                    <span className="mr-1.5 text-white/45">{i + 1}</span>
                    {a.title}
                  </li>
                ))}
              </ol>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#C084FC]">
                Top canciones
              </div>
              <ol className="mt-1.5 space-y-1 text-[11px] font-bold text-white">
                {summary.topTracks.slice(0, 5).map((t, i) => (
                  <li key={t.key} className="truncate">
                    <span className="mr-1.5 text-white/45">{i + 1}</span>
                    {t.title}
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4 border-t border-white/12 pt-3.5">
            <div>
              <div className="text-[10px] font-semibold text-white/55">Minutos escuchados</div>
              <div className="pm-recap-hero-font text-2xl font-extrabold leading-tight text-white">
                {summary.totalMinutes.toLocaleString('es-ES')}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold text-white/55">Género principal</div>
              <div className="pm-recap-hero-font truncate text-lg font-extrabold leading-tight text-[#A3E635]">
                {summary.topGenres[0]?.genre ?? 'Tu mezcla'}
              </div>
            </div>
          </div>

          <div className="mt-3.5 flex items-center justify-between border-t border-white/10 pt-3">
            <PMusicLogo variant="wordmark-only" size={18} color="#FFFFFF" />
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-white/75">
              Recap {summary.periodLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Right: Share CTA & controls */}
      <div className="flex flex-col items-center text-center lg:col-span-6 lg:items-start lg:text-left">
        <p className="hidden text-xs font-bold uppercase tracking-[0.24em] text-[#A3E635] lg:block">
          0{chapterIndex + 1} · Listo para compartir
        </p>
        <h2 className="pm-recap-hero-font hidden text-[54px] font-extrabold leading-[1.0] tracking-tight text-white lg:mt-2 lg:block">
          Tu {summary.periodLabel} en una imagen
        </h2>
        <p className="mt-2 hidden max-w-sm text-sm font-medium text-white/65 lg:block">
          Tarjeta limpia 1080×1920 sin controles ni datos privados, lista para historias o guardar.
        </p>

        <div className="flex w-full max-w-[330px] items-center gap-2.5 lg:mt-7 lg:max-w-sm">
          <button
            type="button"
            data-testid="recap-share-btn"
            disabled={exportStatus === 'busy'}
            onClick={() => onExportCard('share')}
            className="pm-pressable inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-5 py-3.5 text-xs font-extrabold text-[#09090B] transition-transform hover:scale-[1.02] disabled:opacity-70 lg:text-sm"
          >
            <Share2 className="h-4 w-4" />
            <span>
              {exportStatus === 'busy'
                ? 'Generando…'
                : exportStatus === 'shared'
                  ? '¡Compartido!'
                  : exportStatus === 'downloaded'
                    ? '¡Guardada!'
                    : 'Compartir'}
            </span>
          </button>
          <button
            type="button"
            data-testid="recap-download-btn"
            aria-label="Guardar imagen 1080x1920"
            disabled={exportStatus === 'busy'}
            onClick={() => onExportCard('download')}
            className="pm-pressable flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <Download className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Volver al principio"
            onClick={() => onJumpToIndex(0)}
            className="pm-pressable flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </div>
      </div>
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
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false
  );
  const [activeIdx, setActiveIdx] = useState(0);
  const [scrollRatio, setScrollRatio] = useState(0); // 0..1 across all chapters
  const [chapterLocalProgress, setChapterLocalProgress] = useState(0.5);
  const [playlistSavedState, setPlaylistSavedState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [exportStatus, setExportStatus] = useState<'idle' | 'busy' | 'shared' | 'downloaded'>('idle');

  const desktopScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileScrollRef = useRef<HTMLDivElement | null>(null);
  const targetRatioRef = useRef(0);
  const smoothRatioRef = useRef(0);
  const lastPlayedKeyRef = useRef('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const periodKey =
    recapPeriod.mode === 'month'
      ? `m-${recapPeriod.year}-${recapPeriod.month}`
      : `y-${recapPeriod.year}`;

  useEffect(() => {
    setActiveIdx(0);
    setScrollRatio(0);
    setChapterLocalProgress(0.5);
    targetRatioRef.current = 0;
    smoothRatioRef.current = 0;
    setPlaylistSavedState('idle');
    setExportStatus('idle');
    lastPlayedKeyRef.current = '';
    if (desktopScrollRef.current) desktopScrollRef.current.scrollTop = 0;
    if (mobileScrollRef.current) mobileScrollRef.current.scrollTop = 0;
  }, [periodKey]);

  const jumpToChapter = useCallback(
    (index: number) => {
      const clampedIdx = clamp(index, 0, Math.max(0, slides.length - 1));
      triggerHaptic('light');
      if (isDesktop) {
        const el = desktopScrollRef.current;
        if (!el) return;
        const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
        const segSize = slides.length > 1 ? maxScroll / slides.length : 0;
        const targetTop =
          clampedIdx === 0
            ? 0
            : clampedIdx === slides.length - 1
              ? maxScroll
              : segSize * (clampedIdx + 0.5);
        el.scrollTo({ top: targetTop, behavior: reducedMotionPref ? 'auto' : 'smooth' });
      } else {
        const el = mobileScrollRef.current;
        if (!el) return;
        el.scrollTo({
          top: clampedIdx * el.clientHeight,
          behavior: reducedMotionPref ? 'auto' : 'smooth',
        });
      }
    },
    [isDesktop, slides.length, reducedMotionPref]
  );

  // Desktop scroll-world damped rAF scrub engine
  useEffect(() => {
    if (!wrappedModalOpen || !isDesktop || recapLoading) return;
    const el = desktopScrollRef.current;
    if (!el) return;

    const updateTarget = () => {
      const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
      targetRatioRef.current = clamp(el.scrollTop / maxScroll, 0, 1);
    };
    updateTarget();
    el.addEventListener('scroll', updateTarget, { passive: true });

    let rafId = 0;
    const loop = () => {
      const target = targetRatioRef.current;
      const cur = smoothRatioRef.current;
      const next = reducedMotionPref ? target : cur + (target - cur) * 0.14;
      smoothRatioRef.current = Math.abs(target - next) < 0.0005 ? target : next;

      const totalChapters = Math.max(1, slides.length);
      const scaled = smoothRatioRef.current * totalChapters;
      const idx = Math.min(totalChapters - 1, Math.floor(scaled));
      const local = idx === totalChapters - 1 && smoothRatioRef.current >= 0.999 ? 1 : scaled - idx;

      setScrollRatio(smoothRatioRef.current);
      setActiveIdx(idx);
      setChapterLocalProgress(clamp(local, 0, 1));
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      el.removeEventListener('scroll', updateTarget);
      window.cancelAnimationFrame(rafId);
    };
  }, [wrappedModalOpen, isDesktop, recapLoading, slides.length, reducedMotionPref]);

  // Mobile TikTok-style vertical scroll-snap observer
  const handleMobileScroll = useCallback(() => {
    const el = mobileScrollRef.current;
    if (!el || slides.length <= 1) return;
    const vh = Math.max(1, el.clientHeight);
    const maxScroll = Math.max(1, el.scrollHeight - vh);
    const ratio = clamp(el.scrollTop / maxScroll, 0, 1);
    const exactIdx = el.scrollTop / vh;
    const idx = clamp(Math.round(exactIdx), 0, slides.length - 1);
    const distFromCenter = clamp(1 - Math.abs(exactIdx - idx), 0, 1);
    setScrollRatio(ratio);
    setActiveIdx(idx);
    setChapterLocalProgress(0.5 * distFromCenter + 0.5);
  }, [slides.length]);

  const safeIdx = Math.min(activeIdx, Math.max(0, slides.length - 1));
  const activeSlideId: RecapSlideId = slides[safeIdx] ?? 'intro';
  const activeMeta = CHAPTER_META[activeSlideId];

  // Sync audio to currently scrolled chapter
  useEffect(() => {
    if (!wrappedModalOpen || recapLoading || !recapSummary?.hasAnyData) return;
    const targetTrack = getTrackForRecapSlide(
      activeSlideId,
      recapSummary,
      wrappedSoundtrackTracks
    );
    if (!targetTrack) return;
    const key = `${periodKey}:${activeSlideId}:${targetTrack.id}`;
    if (lastPlayedKeyRef.current === key) return;
    lastPlayedKeyRef.current = key;
    if (targetTrack.id !== currentTrack.id) {
      void playTrack(targetTrack, wrappedSoundtrackTracks);
    }
  }, [
    wrappedModalOpen,
    recapLoading,
    recapSummary,
    activeSlideId,
    wrappedSoundtrackTracks,
    periodKey,
    currentTrack.id,
    playTrack,
  ]);

  // Keyboard navigation
  useEffect(() => {
    if (!wrappedModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeRecapModal();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        e.stopImmediatePropagation();
        jumpToChapter(safeIdx + 1);
        return;
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        e.stopImmediatePropagation();
        jumpToChapter(safeIdx - 1);
        return;
      }
      if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        e.stopImmediatePropagation();
        toggleMute();
        return;
      }
      if ([' ', 'l', 'q', 'd', 's', 'r', '/'].includes(e.key.toLowerCase())) {
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [wrappedModalOpen, closeRecapModal, jumpToChapter, safeIdx, toggleMute]);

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

  const handleSaveTopPlaylist = useCallback(async () => {
    if (!recapSummary || playlistSavedState !== 'idle') return;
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
      setPlaylistSavedState('idle');
    }
  }, [recapSummary, playlistSavedState, resolveTopTracksForPlaylist, createPlaylist]);

  const handleExportCard = useCallback(
    async (mode: 'share' | 'download') => {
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
    },
    [recapSummary, exportStatus]
  );

  const now = useMemo(() => new Date(), []);
  const isMonthMode = recapPeriod.mode === 'month';
  const currentMonthLabel = MONTHS_ES[now.getMonth()] ?? 'Mes';
  const isMuted = volume <= 0.001;

  const switchPeriod = (nextPeriod: RecapPeriod) => {
    triggerHaptic('light');
    void openRecapModal(nextPeriod);
  };

  if (!wrappedModalOpen) return null;

  return (
    <div
      data-testid="pmusic-recap-modal"
      className="fixed inset-0 z-[130] overflow-hidden bg-[#08080C] text-white select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`pMusic Recap ${recapSummary?.periodLabel ?? ''}`}
    >
      {/* Dynamic minimalist ambient wash morphing cleanly between chapters */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 transition-opacity duration-500"
        style={{ background: activeMeta.glow }}
      />

      {/* Top continuous hairline scroll progress bar (scroll-world style) */}
      <div className="fixed inset-x-0 top-0 z-50 h-[3px] bg-white/10">
        <div
          data-testid="recap-scroll-progress"
          className="h-full origin-left bg-white transition-transform duration-75"
          style={{
            transform: `scaleX(${slides.length <= 1 ? 1 : Math.max(0.03, scrollRatio)})`,
            backgroundColor: activeMeta.accent,
          }}
        />
      </div>

      {/* Minimalist Floating Header Bar */}
      <header className="fixed inset-x-0 top-0 z-40 flex items-center justify-between gap-3 px-4 pt-[max(1rem,var(--pm-safe-top,env(safe-area-inset-top)))] pb-3 sm:px-8 sm:pt-5">
        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-2 sm:inline-flex">
            <PMusicLogo variant="mark" size={20} color="#FFFFFF" />
            <span className="pm-recap-hero-font text-sm font-extrabold tracking-tight text-white/90">
              Recap
            </span>
          </span>

          {/* Instant 2026 / Month pill switcher */}
          <div className="flex items-center gap-1 rounded-full border border-white/15 bg-black/50 p-1 backdrop-blur-xl">
            <button
              type="button"
              data-testid="recap-period-year-btn"
              onClick={() => switchPeriod({ mode: 'year', year: now.getFullYear() })}
              className={`rounded-full px-3 py-1 text-[11px] font-extrabold transition-colors ${
                !isMonthMode ? 'bg-white text-[#09090B]' : 'text-white/75 hover:text-white'
              }`}
            >
              {now.getFullYear()}
            </button>
            <button
              type="button"
              data-testid="recap-period-month-btn"
              onClick={() =>
                switchPeriod({ mode: 'month', year: now.getFullYear(), month: now.getMonth() })
              }
              className={`rounded-full px-3 py-1 text-[11px] font-extrabold transition-colors ${
                isMonthMode ? 'bg-white text-[#09090B]' : 'text-white/75 hover:text-white'
              }`}
            >
              {currentMonthLabel}
            </button>
          </div>
        </div>

        {/* Minimalist Action Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="recap-mute-btn"
            aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
            onClick={() => toggleMute()}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white backdrop-blur-xl transition-colors hover:bg-white/15"
          >
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          {recapSummary?.hasAnyData && (
            <button
              type="button"
              data-testid="recap-top-share-btn"
              aria-label="Compartir Recap"
              onClick={() => void handleExportCard('share')}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white backdrop-blur-xl transition-colors hover:bg-white/15"
            >
              <Share2 className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            data-testid="recap-close-btn"
            aria-label="Cerrar pMusic Recap"
            onClick={() => closeRecapModal()}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white backdrop-blur-xl transition-colors hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Instant Branded Loader (only during first uncached cloud fetch) */}
      {recapLoading || !recapSummary ? (
        <div
          data-testid="recap-loading-screen"
          className="relative z-30 flex h-full w-full flex-col items-center justify-center gap-5 px-6 text-center"
        >
          <div className="pm-recap-float-idle">
            <PMusicLogo variant="mark" size={56} color="#FFFFFF" />
          </div>
          <p className="pm-recap-hero-font text-2xl font-extrabold text-white">
            Preparando tu Recap
          </p>
          <div className="h-1 w-36 overflow-hidden rounded-full bg-white/15">
            <div className="h-full w-1/2 animate-pulse rounded-full bg-white" />
          </div>
        </div>
      ) : isDesktop ? (
        /* ── DESKTOP (16:9 WIDESCREEN CONTROLLED SCROLL — scroll-world choreography) ── */
        <div
          ref={desktopScrollRef}
          data-testid="recap-desktop-scroll"
          className="relative z-20 h-full w-full overflow-y-auto scroll-smooth pm-no-scrollbar"
        >
          {/* Sticky 16:9 cinematic viewport */}
          <div className="sticky top-0 flex h-screen w-full items-center justify-center overflow-hidden px-10">
            <div className="relative flex aspect-video max-h-[82vh] w-full max-w-[1380px] items-center justify-center">
              <RecapChapterContent
                slideId={activeSlideId}
                summary={recapSummary}
                slideCount={slides.length}
                chapterIndex={safeIdx}
                localProgress={chapterLocalProgress}
                isDesktop={true}
                reducedMotion={reducedMotionPref}
                playlistSavedState={playlistSavedState}
                exportStatus={exportStatus}
                onSaveTopPlaylist={() => void handleSaveTopPlaylist()}
                onExportCard={(m) => void handleExportCard(m)}
                onJumpToIndex={jumpToChapter}
              />
            </div>

            {/* Right-side scroll-world route navigation rail */}
            {slides.length > 1 && (
              <nav
                aria-label="Capítulos del Recap"
                className="fixed right-6 top-1/2 z-40 flex -translate-y-1/2 flex-col items-end gap-2.5"
              >
                {slides.map((id, idx) => {
                  const isActive = idx === safeIdx;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => jumpToChapter(idx)}
                      className="group flex items-center gap-2.5 py-0.5 text-right"
                    >
                      <span
                        className={`text-[11px] font-bold tracking-wide transition-all ${
                          isActive
                            ? 'translate-x-0 text-white opacity-100'
                            : 'translate-x-1 text-white/40 opacity-0 group-hover:translate-x-0 group-hover:opacity-80'
                        }`}
                      >
                        {CHAPTER_META[id].label}
                      </span>
                      <span
                        className={`block rounded-full transition-all ${
                          isActive ? 'h-5 w-1.5 bg-white' : 'h-1.5 w-1.5 bg-white/30 group-hover:bg-white/70'
                        }`}
                        style={isActive ? { backgroundColor: activeMeta.accent } : undefined}
                      />
                    </button>
                  );
                })}
              </nav>
            )}

            {/* Bottom scroll hint (fades cleanly once scrolling begins) */}
            {slides.length > 1 && (
              <div
                className="pointer-events-none fixed bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-2 text-xs font-semibold tracking-wide text-white/45 transition-opacity duration-300"
                style={{ opacity: scrollRatio < 0.08 ? 1 : 0 }}
              >
                <span>Haz scroll para explorar</span>
                <ArrowDown className="h-3.5 w-3.5 animate-bounce" />
              </div>
            )}
          </div>

          {/* Scroll runway track driving the sticky 16:9 stage */}
          <div
            aria-hidden="true"
            style={{
              height: slides.length <= 1 ? '1px' : `${slides.length * 125}vh`,
            }}
          />
        </div>
      ) : (
        /* ── MOBILE (TIKTOK-STYLE VERTICAL SCROLL-SNAP) ── */
        <>
          <div
            ref={mobileScrollRef}
            data-testid="recap-mobile-tiktok-feed"
            onScroll={handleMobileScroll}
            className="relative z-20 h-[100dvh] w-full snap-y snap-mandatory overflow-y-auto pm-no-scrollbar"
          >
            {slides.map((id, idx) => (
              <section
                key={id}
                className="relative flex h-[100dvh] w-full snap-start snap-always flex-col items-center justify-center pt-16 pb-10"
              >
                <RecapChapterContent
                  slideId={id}
                  summary={recapSummary}
                  slideCount={slides.length}
                  chapterIndex={idx}
                  localProgress={idx === safeIdx ? chapterLocalProgress : 0.5}
                  isDesktop={false}
                  reducedMotion={reducedMotionPref}
                  playlistSavedState={playlistSavedState}
                  exportStatus={exportStatus}
                  onSaveTopPlaylist={() => void handleSaveTopPlaylist()}
                  onExportCard={(m) => void handleExportCard(m)}
                  onJumpToIndex={jumpToChapter}
                />
              </section>
            ))}
          </div>

          {/* Minimalist right-edge vertical pill dots on mobile */}
          {slides.length > 1 && (
            <div className="pointer-events-none fixed right-3 top-1/2 z-40 flex -translate-y-1/2 flex-col gap-1.5">
              {slides.map((id, idx) => (
                <span
                  key={id}
                  className={`block rounded-full transition-all ${
                    idx === safeIdx ? 'h-5 w-1 bg-white' : 'h-1.5 w-1 bg-white/25'
                  }`}
                  style={idx === safeIdx ? { backgroundColor: activeMeta.accent } : undefined}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};
