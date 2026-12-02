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
import { RecapMagicCanvas } from './RecapMagicCanvas.tsx';

interface ChapterMeta {
  label: string;
  accent: string;
  glowRgba: string;
}

const CHAPTER_META: Record<RecapSlideId, ChapterMeta> = {
  intro: { label: 'Intro', accent: '#C084FC', glowRgba: 'rgba(168,85,247,0.42)' },
  minutes: { label: 'Minutos', accent: '#A3E635', glowRgba: 'rgba(163,230,53,0.34)' },
  genres: { label: 'Géneros', accent: '#FB7185', glowRgba: 'rgba(244,63,94,0.38)' },
  'top-track': { label: 'Canción #1', accent: '#34D399', glowRgba: 'rgba(52,211,153,0.36)' },
  'top-tracks': { label: 'Top 5', accent: '#E879F9', glowRgba: 'rgba(232,121,249,0.38)' },
  'top-artist': { label: 'Artista #1', accent: '#FBBF24', glowRgba: 'rgba(251,191,36,0.36)' },
  'top-artists': { label: 'Artistas', accent: '#38BDF8', glowRgba: 'rgba(56,189,248,0.38)' },
  'top-albums': { label: 'Álbumes', accent: '#F472B6', glowRgba: 'rgba(244,114,182,0.38)' },
  'final-card': { label: 'Resumen', accent: '#A3E635', glowRgba: 'rgba(168,85,247,0.40)' },
};

const clamp = (x: number, min = 0, max = 1): number => Math.min(max, Math.max(min, x));

function getInitials(label: string): string {
  const words = label
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'pM';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
}

/** Sculpted 3D extruded typography shadow stack (zero WebGL overhead, 60fps crisp vector) */
function text3DStyle(glowRgba: string): React.CSSProperties {
  return {
    textShadow: `0 1px 0 rgba(255,255,255,0.22), 0 3px 0 #1d1236, 0 6px 0 #130b24, 0 10px 0 #090612, 0 22px 42px rgba(0,0,0,0.82), 0 0 46px ${glowRgba}`,
  };
}

/**
 * Interactive 3D perspective album/artist cover with sculpted angle,
 * extruded back glow halo, and subtle pointer tilt.
 */
const Cover3D: React.FC<{
  src?: string;
  label: string;
  accent?: string;
  sizeClass?: string;
  round?: 'full' | 'xl' | '2xl' | '3xl';
  defaultTiltY?: number;
  reducedMotion?: boolean;
}> = ({
  src,
  label,
  accent = '#C084FC',
  sizeClass = 'h-60 w-60',
  round = '3xl',
  defaultTiltY = -10,
  reducedMotion = false,
}) => {
  const [failed, setFailed] = useState(false);
  const [tilt, setTilt] = useState<{ rx: number; ry: number }>({
    rx: reducedMotion ? 0 : 4,
    ry: reducedMotion ? 0 : defaultTiltY,
  });

  const roundClass =
    round === 'full'
      ? 'rounded-full'
      : round === '3xl'
        ? 'rounded-[30px]'
        : round === 'xl'
          ? 'rounded-xl'
          : 'rounded-2xl';

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    setTilt({ rx: -ny * 18, ry: nx * 22 });
  };

  const handleLeave = () => {
    setTilt({
      rx: reducedMotion ? 0 : 4,
      ry: reducedMotion ? 0 : defaultTiltY,
    });
  };

  return (
    <div
      style={{ perspective: '1100px' }}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className="relative inline-flex items-center justify-center"
    >
      {/* Back ambient volumetric halo */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-4 ${roundClass} opacity-45 blur-2xl transition-opacity duration-500`}
        style={{ background: accent }}
      />

      <div
        style={{
          transformStyle: 'preserve-3d',
          transform: reducedMotion
            ? 'none'
            : `rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
          transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className={`relative ${sizeClass} ${roundClass} shadow-[0_32px_70px_rgba(0,0,0,0.78)] ring-1 ring-white/25`}
      >
        {src && !failed ? (
          <img
            src={src}
            alt={label}
            onError={() => setFailed(true)}
            className={`h-full w-full ${roundClass} object-cover`}
          />
        ) : (
          <div
            aria-hidden="true"
            className={`flex h-full w-full items-center justify-center ${roundClass} bg-gradient-to-br from-[#A855F7]/75 via-[#18181B] to-[#09090B] font-extrabold text-white`}
          >
            <span className="pm-recap-hero-font text-3xl tracking-tight">{getInitials(label)}</span>
          </div>
        )}
        {/* Subtle 3D glass specular sheen */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 ${roundClass} bg-gradient-to-tr from-transparent via-white/[0.06] to-white/20`}
        />
      </div>
    </div>
  );
};

const SmallThumb: React.FC<{
  src?: string;
  label: string;
  round?: 'full' | 'xl';
}> = ({ src, label, round = 'xl' }) => {
  const [failed, setFailed] = useState(false);
  const rc = round === 'full' ? 'rounded-full' : 'rounded-xl';
  if (src && !failed) {
    return (
      <img
        src={src}
        alt={label}
        onError={() => setFailed(true)}
        className={`h-11 w-11 shrink-0 ${rc} object-cover ring-1 ring-white/15 lg:h-12 lg:w-12`}
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className={`flex h-11 w-11 shrink-0 items-center justify-center ${rc} bg-white/10 text-xs font-extrabold text-white ring-1 ring-white/15 lg:h-12 lg:w-12`}
    >
      {getInitials(label)}
    </div>
  );
};

/**
 * Generates a continuous smooth winding S-curve Bezier path across a 1000-wide
 * SVG coordinate space so the glowing light ribbon gracefully snakes around
 * every milestone down the page.
 */
function buildWindingRibbon(count: number, sectionH: number): {
  d: string;
  totalH: number;
  nodes: Array<{ x: number; y: number }>;
} {
  const totalH = Math.max(sectionH, count * sectionH);
  const nodes: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < count; i++) {
    const y = i * sectionH + sectionH * 0.5;
    let x = 500;
    if (i === 0 || i === count - 1) {
      x = 500;
    } else if (i % 2 === 1) {
      x = 760; // curves to right side
    } else {
      x = 240; // curves to left side
    }
    nodes.push({ x, y });
  }

  if (nodes.length === 0) return { d: '', totalH, nodes };

  // Start gracefully near the top center above Intro
  let d = `M 500 ${Math.max(40, nodes[0]!.y - sectionH * 0.34)} L ${nodes[0]!.x} ${nodes[0]!.y}`;
  for (let i = 1; i < nodes.length; i++) {
    const prev = nodes[i - 1]!;
    const curr = nodes[i]!;
    const midY = (prev.y + curr.y) / 2;
    d += ` C ${prev.x} ${midY}, ${curr.x} ${midY}, ${curr.x} ${curr.y}`;
  }
  return { d, totalH, nodes };
}

interface MilestoneProps {
  slideId: RecapSlideId;
  summary: RecapSummary;
  slideCount: number;
  index: number;
  isDesktop: boolean;
  reducedMotion: boolean;
  playlistSavedState: 'idle' | 'saving' | 'saved';
  exportStatus: 'idle' | 'busy' | 'shared' | 'downloaded';
  onSaveTopPlaylist: () => void;
  onExportCard: (mode: 'share' | 'download') => void;
  onJumpToIndex: (index: number) => void;
}

const MagicalMilestone: React.FC<MilestoneProps> = ({
  slideId,
  summary,
  slideCount,
  index,
  isDesktop,
  reducedMotion,
  playlistSavedState,
  exportStatus,
  onSaveTopPlaylist,
  onExportCard,
  onJumpToIndex,
}) => {
  const meta = CHAPTER_META[slideId];
  // On desktop, alternate sides opposite the winding glowing ribbon!
  const alignRight = isDesktop && index > 0 && index < slideCount - 1 && index % 2 === 0;
  const sideContainerClass = isDesktop
    ? alignRight
      ? 'ml-auto mr-14 w-full max-w-[660px]'
      : 'ml-14 mr-auto w-full max-w-[660px]'
    : 'mx-auto w-full max-w-md';

  // 1. INTRO (Centered Magical Arrival)
  if (slideId === 'intro') {
    return (
      <div
        data-testid="recap-slide-intro"
        className="mx-auto flex w-full max-w-4xl flex-col items-center px-6 text-center"
      >
        <span className="mb-5 text-xs font-bold uppercase tracking-[0.3em] text-white/60">
          {summary.periodLabel}
          {summary.startedFromLabel ? ` · ${summary.startedFromLabel}` : ''}
        </span>

        <div className="flex flex-col items-center gap-2 lg:flex-row lg:items-baseline lg:gap-5">
          <PMusicLogo variant="wordmark-only" size={isDesktop ? 66 : 44} color="#FFFFFF" />
          <h1
            style={text3DStyle(meta.glowRgba)}
            className="pm-recap-hero-font text-[68px] font-extrabold leading-[0.9] tracking-tight text-white lg:text-[106px]"
          >
            Recap
          </h1>
        </div>

        {summary.hasAnyData ? (
          <>
            <p className="mt-6 max-w-md text-base font-medium leading-relaxed text-white/75 lg:text-lg">
              Sigue la línea de luz por tu {summary.periodLabel}.{' '}
              <span className="font-bold text-white">
                {summary.totalPlays.toLocaleString('es-ES')} escuchas reales
              </span>{' '}
              al ritmo de tu tema #1.
            </p>

            <button
              type="button"
              onClick={() => onJumpToIndex(1)}
              className="pm-pressable mt-10 inline-flex items-center gap-2.5 rounded-full bg-white px-7 py-3.5 text-sm font-extrabold text-[#09090B] shadow-[0_14px_40px_rgba(192,132,252,0.35)] transition-transform hover:scale-[1.03] active:scale-95"
            >
              <span>Bajar por tu viaje</span>
              <ArrowDown className="h-4 w-4" />
            </button>
          </>
        ) : (
          <div className="mt-8 max-w-md border-t border-white/15 pt-6">
            <p className="pm-recap-hero-font text-2xl font-extrabold text-white">
              Aún no hay escuchas en {summary.periodLabel}
            </p>
            <p className="mt-2 text-sm font-medium leading-relaxed text-white/65">
              Escucha tus canciones favoritas (con o sin conexión) y tu pMusic Recap cobrará vida automáticamente con tus datos reales.
            </p>
          </div>
        )}
      </div>
    );
  }

  // 2. MINUTOS ESCUCHADOS
  if (slideId === 'minutes') {
    return (
      <div data-testid="recap-slide-minutes" className={`${sideContainerClass} px-6`}>
        <p className="text-xs font-bold uppercase tracking-[0.26em]" style={{ color: meta.accent }}>
          0{index + 1} · Tiempo en tu mundo
        </p>
        <div
          style={text3DStyle(meta.glowRgba)}
          className="pm-recap-hero-font mt-3 text-[86px] font-extrabold leading-[0.88] tracking-tight text-white sm:text-[104px] lg:text-[146px]"
        >
          {summary.totalMinutes.toLocaleString('es-ES')}
        </div>
        <p className="pm-recap-hero-font mt-1 text-3xl font-extrabold text-white/85 lg:text-5xl">
          minutos escuchados
        </p>
        <p className="mt-5 max-w-lg text-base font-medium leading-relaxed text-white/75 lg:text-lg">
          {summary.minutesComparison}.
        </p>

        <div className="mt-7 flex flex-wrap items-center gap-8 border-t border-white/15 pt-5">
          <div>
            <div className="pm-recap-hero-font text-3xl font-extrabold text-white">
              {summary.totalHours.toLocaleString('es-ES')} h
            </div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
              Horas
            </div>
          </div>
          <div>
            <div
              className="pm-recap-hero-font text-3xl font-extrabold"
              style={{ color: meta.accent }}
            >
              {summary.totalPlays.toLocaleString('es-ES')}
            </div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
              Escuchas
            </div>
          </div>
          <div>
            <div className="pm-recap-hero-font text-3xl font-extrabold text-white">
              {Math.max(1, summary.longestStreakDays)} d
            </div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
              Mejor racha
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
      <div data-testid="recap-slide-genres" className={`${sideContainerClass} px-6`}>
        <p className="text-xs font-bold uppercase tracking-[0.26em]" style={{ color: meta.accent }}>
          0{index + 1} · Tu atmósfera sonora
        </p>
        <h2
          style={text3DStyle(meta.glowRgba)}
          className="pm-recap-hero-font mt-3 break-words text-[48px] font-extrabold leading-[0.98] tracking-tight text-white lg:text-[76px]"
        >
          {summary.topGenres[0]?.genre}
        </h2>

        <div className="mt-7 space-y-4">
          {summary.topGenres.slice(0, 5).map((g, idx) => {
            const pct = Math.max(14, Math.round((g.minutes / maxMin) * 100));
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
                    className="h-full rounded-full"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: idx === 0 ? meta.accent : 'rgba(255,255,255,0.72)',
                      boxShadow: idx === 0 ? `0 0 18px ${meta.glowRgba}` : undefined,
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

  // 4. CANCIÓN NÚMERO 1 (Portada 3D + Letras 3D)
  if (slideId === 'top-track' && summary.topTracks[0]) {
    const top1 = summary.topTracks[0];
    return (
      <div
        data-testid="recap-slide-top-track"
        className={`${sideContainerClass} flex flex-col items-center gap-8 px-6 text-center lg:flex-row lg:items-center lg:text-left`}
      >
        <Cover3D
          src={top1.thumbnailUrl}
          label={top1.title}
          accent={meta.accent}
          sizeClass="h-56 w-56 lg:h-72 lg:w-72"
          round="3xl"
          defaultTiltY={alignRight ? -12 : 12}
          reducedMotion={reducedMotion}
        />

        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-[0.26em]" style={{ color: meta.accent }}>
            0{index + 1} · Tu canción #1
          </p>
          <h2
            style={text3DStyle(meta.glowRgba)}
            className="pm-recap-hero-font mt-2 line-clamp-2 text-[42px] font-extrabold leading-[1.0] tracking-tight text-white lg:text-[62px]"
          >
            {top1.title}
          </h2>
          <p className="mt-2 truncate text-xl font-bold text-white/75 lg:text-2xl">
            {top1.subtitle}
          </p>

          <div className="mt-5 flex items-center justify-center gap-6 border-t border-white/15 pt-4 lg:justify-start">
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
                min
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
      <div data-testid="recap-slide-top-tracks" className={`${sideContainerClass} px-6`}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.26em]" style={{ color: meta.accent }}>
              0{index + 1} · En bucle
            </p>
            <h2
              style={text3DStyle(meta.glowRgba)}
              className="pm-recap-hero-font mt-1 text-[42px] font-extrabold leading-[1.02] tracking-tight text-white lg:text-[58px]"
            >
              Top 5 canciones
            </h2>
          </div>

          <button
            type="button"
            data-testid="recap-save-playlist-btn"
            onClick={onSaveTopPlaylist}
            disabled={playlistSavedState !== 'idle'}
            className="pm-pressable inline-flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-xs font-extrabold text-[#09090B] transition-transform hover:scale-[1.03] disabled:opacity-85"
          >
            {playlistSavedState === 'saved' ? (
              <>
                <Check className="h-4 w-4 text-emerald-600" />
                <span>Guardada</span>
              </>
            ) : playlistSavedState === 'saving' ? (
              <span>Guardando…</span>
            ) : (
              <>
                <ListMusic className="h-4 w-4" />
                <span>Guardar playlist</span>
              </>
            )}
          </button>
        </div>

        <div className="mt-6 divide-y divide-white/10">
          {summary.topTracks.slice(0, 5).map((t, idx) => (
            <div key={t.key} className="flex items-center gap-3.5 py-3 lg:py-3.5">
              <span
                className="pm-recap-hero-font w-7 shrink-0 text-xl font-extrabold lg:text-2xl"
                style={{ color: idx === 0 ? meta.accent : 'rgba(255,255,255,0.42)' }}
              >
                {idx + 1}
              </span>
              <SmallThumb src={t.thumbnailUrl} label={t.title} round="xl" />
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

  // 6. ARTISTA NÚMERO 1 (Retrato 3D + Letras 3D)
  if (slideId === 'top-artist' && summary.topArtists[0]) {
    const artist1 = summary.topArtists[0];
    return (
      <div
        data-testid="recap-slide-top-artist"
        className={`${sideContainerClass} flex flex-col items-center gap-8 px-6 text-center lg:flex-row lg:items-center lg:text-left`}
      >
        <Cover3D
          src={artist1.thumbnailUrl}
          label={artist1.title}
          accent={meta.accent}
          sizeClass="h-52 w-52 lg:h-68 lg:w-68"
          round="full"
          defaultTiltY={alignRight ? -10 : 10}
          reducedMotion={reducedMotion}
        />

        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-[0.26em]" style={{ color: meta.accent }}>
            0{index + 1} · Tu artista #1
          </p>
          <h2
            style={text3DStyle(meta.glowRgba)}
            className="pm-recap-hero-font mt-2 line-clamp-2 text-[44px] font-extrabold leading-[0.98] tracking-tight text-white lg:text-[68px]"
          >
            {artist1.title}
          </h2>
          {artist1.topTrackTitle && (
            <p className="mt-2 truncate text-sm font-semibold text-white/65 lg:text-base">
              Tema favorito: <span className="text-white">{artist1.topTrackTitle}</span>
            </p>
          )}

          <div className="mt-5 flex items-center justify-center gap-6 border-t border-white/15 pt-4 lg:justify-start">
            <div>
              <span
                className="pm-recap-hero-font text-3xl font-extrabold lg:text-4xl"
                style={{ color: meta.accent }}
              >
                {artist1.minutes}
              </span>
              <span className="ml-2 text-xs font-semibold uppercase tracking-wider text-white/55">
                min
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
      <div data-testid="recap-slide-top-artists" className={`${sideContainerClass} px-6`}>
        <p className="text-xs font-bold uppercase tracking-[0.26em]" style={{ color: meta.accent }}>
          0{index + 1} · Tu alineación
        </p>
        <h2
          style={text3DStyle(meta.glowRgba)}
          className="pm-recap-hero-font mt-1 text-[42px] font-extrabold leading-[1.02] tracking-tight text-white lg:text-[58px]"
        >
          Top 5 artistas
        </h2>

        <div className="mt-6 divide-y divide-white/10">
          {summary.topArtists.slice(0, 5).map((a, idx) => (
            <div key={a.key} className="flex items-center gap-3.5 py-3 lg:py-3.5">
              <span
                className="pm-recap-hero-font w-7 shrink-0 text-xl font-extrabold lg:text-2xl"
                style={{ color: idx === 0 ? meta.accent : 'rgba(255,255,255,0.42)' }}
              >
                {idx + 1}
              </span>
              <SmallThumb src={a.thumbnailUrl} label={a.title} round="full" />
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
    return (
      <div data-testid="recap-slide-top-albums" className={`${sideContainerClass} px-6`}>
        <p className="text-xs font-bold uppercase tracking-[0.26em]" style={{ color: meta.accent }}>
          0{index + 1} · De principio a fin
        </p>
        <h2
          style={text3DStyle(meta.glowRgba)}
          className="pm-recap-hero-font mt-1 text-[40px] font-extrabold leading-[1.02] tracking-tight text-white lg:text-[56px]"
        >
          Tus álbumes top
        </h2>

        <div className="my-6 flex items-center gap-4">
          {summary.topAlbums.slice(0, 3).map((al, i) => (
            <Cover3D
              key={al.key}
              src={al.thumbnailUrl}
              label={al.title}
              accent={meta.accent}
              sizeClass="h-24 w-24 lg:h-32 lg:w-32"
              round="2xl"
              defaultTiltY={i === 0 ? 10 : i === 2 ? -10 : 0}
              reducedMotion={reducedMotion}
            />
          ))}
        </div>

        <div className="divide-y divide-white/10">
          {summary.topAlbums.slice(0, 5).map((al, idx) => (
            <div key={al.key} className="flex items-center gap-3.5 py-2.5">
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

  // 9. RESUMEN FINAL (Centered Crown + Punchy Spotify-Style Poster)
  return (
    <div
      data-testid="recap-slide-final-card"
      className="mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-8 px-6 lg:grid-cols-12 lg:gap-12"
    >
      <div className="flex justify-center lg:col-span-6 lg:justify-end">
        <div
          data-testid="recap-final-poster"
          className="relative w-full max-w-[330px] overflow-hidden rounded-[26px] bg-[#09090B] p-5 shadow-[0_36px_90px_rgba(0,0,0,0.82)] ring-1 ring-white/18 lg:max-w-[360px]"
        >
          <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-[#A855F7] to-[#A3E635]" />

          <div className="mt-2 flex justify-center">
            <Cover3D
              src={summary.topTracks[0]?.thumbnailUrl ?? summary.topArtists[0]?.thumbnailUrl}
              label={summary.topTracks[0]?.title ?? 'pMusic'}
              accent="#A855F7"
              sizeClass="h-32 w-32 lg:h-36 lg:w-36"
              round="2xl"
              defaultTiltY={0}
              reducedMotion={reducedMotion}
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

      <div className="flex flex-col items-center text-center lg:col-span-6 lg:items-start lg:text-left">
        <p className="hidden text-xs font-bold uppercase tracking-[0.26em] text-[#A3E635] lg:block">
          0{index + 1} · Final del viaje
        </p>
        <h2
          style={text3DStyle('rgba(163,230,53,0.34)')}
          className="pm-recap-hero-font hidden text-[54px] font-extrabold leading-[1.0] tracking-tight text-white lg:mt-2 lg:block"
        >
          Tu {summary.periodLabel} en una imagen
        </h2>
        <p className="mt-2 hidden max-w-sm text-sm font-medium text-white/65 lg:block">
          Tarjeta limpia 1080×1920 sin controles ni datos privados, lista para compartir o guardar.
        </p>

        <div className="flex w-full max-w-[330px] items-center gap-2.5 lg:mt-7 lg:max-w-sm">
          <button
            type="button"
            data-testid="recap-share-btn"
            disabled={exportStatus === 'busy'}
            onClick={() => onExportCard('share')}
            className="pm-pressable inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-5 py-3.5 text-xs font-extrabold text-[#09090B] shadow-[0_14px_36px_rgba(163,230,53,0.28)] transition-transform hover:scale-[1.02] disabled:opacity-70 lg:text-sm"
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
            aria-label="Volver arriba"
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
  const [playlistSavedState, setPlaylistSavedState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [exportStatus, setExportStatus] = useState<'idle' | 'busy' | 'shared' | 'downloaded'>('idle');

  // Direct DOM/rAF refs for butter-smooth 60-120fps scrolling without React re-renders
  const desktopScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileScrollRef = useRef<HTMLDivElement | null>(null);
  const scrollRatioRef = useRef(0);
  const topProgressRef = useRef<HTMLDivElement | null>(null);
  const fogBackRef = useRef<HTMLDivElement | null>(null);
  const fogMidRef = useRef<HTMLDivElement | null>(null);
  const glowPathRef = useRef<SVGPathElement | null>(null);
  const corePathRef = useRef<SVGPathElement | null>(null);
  const orbGroupRef = useRef<SVGGElement | null>(null);
  const nodeCircleRefs = useRef<Array<SVGCircleElement | null>>([]);
  const startedAudioPeriodRef = useRef<string>('');

  const SECTION_H = 680; // Logical height per milestone along the continuous winding page
  const ribbon = useMemo(
    () => buildWindingRibbon(slides.length, SECTION_H),
    [slides.length]
  );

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
    scrollRatioRef.current = 0;
    setPlaylistSavedState('idle');
    setExportStatus('idle');
    startedAudioPeriodRef.current = '';
    if (desktopScrollRef.current) desktopScrollRef.current.scrollTop = 0;
    if (mobileScrollRef.current) mobileScrollRef.current.scrollTop = 0;
  }, [periodKey]);

  // Play ONLY your #1 most listened song continuously for the entire Recap (zero track switching!)
  useEffect(() => {
    if (!wrappedModalOpen || recapLoading || !recapSummary?.hasAnyData) return;
    if (startedAudioPeriodRef.current === periodKey) return;
    const top1Song = getTrackForRecapSlide('top-track', recapSummary, wrappedSoundtrackTracks);
    if (!top1Song) return;
    startedAudioPeriodRef.current = periodKey;
    if (top1Song.id !== currentTrack.id) {
      void playTrack(top1Song, [top1Song, ...wrappedSoundtrackTracks.filter((t) => t.id !== top1Song.id)]);
    }
  }, [
    wrappedModalOpen,
    recapLoading,
    recapSummary,
    wrappedSoundtrackTracks,
    periodKey,
    currentTrack.id,
    playTrack,
  ]);

  const jumpToChapter = useCallback(
    (index: number) => {
      const clampedIdx = clamp(index, 0, Math.max(0, slides.length - 1));
      triggerHaptic('light');
      if (isDesktop) {
        const el = desktopScrollRef.current;
        if (!el) return;
        const targetEl = el.querySelector<HTMLElement>(`[data-recap-section="${clampedIdx}"]`);
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: reducedMotionPref ? 'auto' : 'smooth', block: 'center' });
        }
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

  // Desktop 60fps ref-driven glowing light ribbon + volumetric mist parallax loop
  useEffect(() => {
    if (!wrappedModalOpen || !isDesktop || recapLoading) return;
    const scroller = desktopScrollRef.current;
    if (!scroller) return;

    let pathTotalLen = 0;
    const measurePath = () => {
      if (corePathRef.current) {
        pathTotalLen = corePathRef.current.getTotalLength();
        if (glowPathRef.current) {
          glowPathRef.current.style.strokeDasharray = `${pathTotalLen}`;
        }
        corePathRef.current.style.strokeDasharray = `${pathTotalLen}`;
      }
    };
    measurePath();

    let targetRatio = 0;
    let smoothRatio = 0;
    let lastReportedIdx = 0;

    const onScroll = () => {
      const maxScroll = Math.max(1, scroller.scrollHeight - scroller.clientHeight);
      targetRatio = clamp(scroller.scrollTop / maxScroll, 0, 1);
    };
    onScroll();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measurePath);

    let rafId = 0;
    const tick = () => {
      smoothRatio = reducedMotionPref
        ? targetRatio
        : smoothRatio + (targetRatio - smoothRatio) * 0.14;
      if (Math.abs(targetRatio - smoothRatio) < 0.0004) smoothRatio = targetRatio;
      scrollRatioRef.current = smoothRatio;

      // Top hairline progress bar
      if (topProgressRef.current) {
        const sx = slides.length <= 1 ? 1 : Math.max(0.03, smoothRatio);
        topProgressRef.current.style.transform = `scaleX(${sx.toFixed(4)})`;
      }

      // Volumetric 3D mist parallax
      if (!reducedMotionPref) {
        if (fogBackRef.current) {
          fogBackRef.current.style.transform = `translate3d(0, ${(-smoothRatio * 140).toFixed(1)}px, 0)`;
        }
        if (fogMidRef.current) {
          fogMidRef.current.style.transform = `translate3d(${(Math.sin(smoothRatio * Math.PI * 2) * 40).toFixed(1)}px, ${(-smoothRatio * 240).toFixed(1)}px, 0)`;
        }
      }

      // Illuminate winding glowing light ribbon & move travelling orb
      if (pathTotalLen > 0 && corePathRef.current && glowPathRef.current) {
        const drawProgress = slides.length <= 1 ? 1 : clamp(0.06 + smoothRatio * 0.94, 0, 1);
        const offset = pathTotalLen * (1 - drawProgress);
        glowPathRef.current.style.strokeDashoffset = `${offset.toFixed(2)}`;
        corePathRef.current.style.strokeDashoffset = `${offset.toFixed(2)}`;

        if (orbGroupRef.current) {
          const pt = corePathRef.current.getPointAtLength(pathTotalLen * drawProgress);
          orbGroupRef.current.setAttribute('transform', `translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)})`);
        }

        // Light up passed milestone nodes along the path
        for (let i = 0; i < slides.length; i++) {
          const circle = nodeCircleRefs.current[i];
          if (!circle) continue;
          const threshold = slides.length <= 1 ? 0 : i / Math.max(1, slides.length - 1);
          const lit = smoothRatio + 0.06 >= threshold;
          circle.style.opacity = lit ? '1' : '0.25';
        }
      }

      // Only notify React state when crossing into a new milestone (for right nav dots)
      const approxIdx = clamp(
        Math.round(smoothRatio * Math.max(0, slides.length - 1)),
        0,
        Math.max(0, slides.length - 1)
      );
      if (approxIdx !== lastReportedIdx) {
        lastReportedIdx = approxIdx;
        setActiveIdx(approxIdx);
      }

      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      scroller.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measurePath);
      window.cancelAnimationFrame(rafId);
    };
  }, [wrappedModalOpen, isDesktop, recapLoading, slides.length, reducedMotionPref]);

  // Mobile TikTok-style scroll handler
  const handleMobileScroll = useCallback(() => {
    const el = mobileScrollRef.current;
    if (!el || slides.length <= 1) return;
    const vh = Math.max(1, el.clientHeight);
    const maxScroll = Math.max(1, el.scrollHeight - vh);
    const ratio = clamp(el.scrollTop / maxScroll, 0, 1);
    scrollRatioRef.current = ratio;
    if (topProgressRef.current) {
      topProgressRef.current.style.transform = `scaleX(${Math.max(0.03, ratio).toFixed(4)})`;
    }
    const idx = clamp(Math.round(el.scrollTop / vh), 0, slides.length - 1);
    setActiveIdx((prev) => (prev === idx ? prev : idx));
  }, [slides.length]);

  const safeIdx = Math.min(activeIdx, Math.max(0, slides.length - 1));
  const activeSlideId: RecapSlideId = slides[safeIdx] ?? 'intro';
  const activeMeta = CHAPTER_META[activeSlideId];

  // Keyboard shortcuts
  useEffect(() => {
    if (!wrappedModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeRecapModal();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        e.stopImmediatePropagation();
        jumpToChapter(safeIdx + 1);
        return;
      }
      if (e.key === 'ArrowUp' || e.key === 'PageUp') {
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
      className="fixed inset-0 z-[130] overflow-hidden bg-[#05050A] text-white select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`pMusic Recap ${recapSummary?.periodLabel ?? ''}`}
    >
      {/* Layered Volumetric 3D Atmospheric Fog (GPU translate3d parallax, zero repaints) */}
      <div
        ref={fogBackRef}
        aria-hidden="true"
        className="pointer-events-none fixed -inset-24 z-0 will-change-transform"
        style={{
          background:
            'radial-gradient(ellipse 65% 48% at 20% 22%, rgba(124,58,237,0.28) 0%, transparent 65%), radial-gradient(ellipse 58% 45% at 84% 68%, rgba(14,165,233,0.22) 0%, transparent 62%)',
        }}
      />
      <div
        ref={fogMidRef}
        aria-hidden="true"
        className="pointer-events-none fixed -inset-24 z-0 will-change-transform"
        style={{
          background:
            'radial-gradient(ellipse 50% 42% at 72% 28%, rgba(232,121,249,0.18) 0%, transparent 62%), radial-gradient(ellipse 52% 44% at 24% 78%, rgba(16,185,129,0.16) 0%, transparent 64%)',
        }}
      />

      {/* 60fps Magical Stardust & Floating Bokeh Motes */}
      <RecapMagicCanvas reducedMotion={reducedMotionPref} scrollRatioRef={scrollRatioRef} />

      {/* Top continuous hairline scroll progress bar */}
      <div className="fixed inset-x-0 top-0 z-50 h-[3px] bg-white/10">
        <div
          ref={topProgressRef}
          data-testid="recap-scroll-progress"
          className="h-full origin-left will-change-transform"
          style={{
            transform: 'scaleX(0.04)',
            background: 'linear-gradient(90deg, #C084FC 0%, #38BDF8 50%, #A3E635 100%)',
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
        /* ── DESKTOP: CONTINUOUS MAGICAL 3D-DEPTH SCROLL WORLD WITH WINDING GLOWING LIGHT PATH ── */
        <div
          ref={desktopScrollRef}
          data-testid="recap-desktop-scroll"
          className="relative z-20 h-full w-full overflow-y-auto pm-no-scrollbar"
        >
          <div
            className="relative mx-auto w-full max-w-[1440px]"
            style={{ minHeight: '100vh', height: slides.length <= 1 ? '100vh' : `${ribbon.totalH}px` }}
          >
            {/* Full-height winding glowing light ribbon behind the milestones */}
            {slides.length > 1 && (
              <svg
                data-testid="recap-glowing-ribbon"
                viewBox={`0 0 1000 ${ribbon.totalH}`}
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                <defs>
                  <linearGradient id="pmRecapRibbonGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#C084FC" />
                    <stop offset="28%" stopColor="#38BDF8" />
                    <stop offset="56%" stopColor="#34D399" />
                    <stop offset="80%" stopColor="#FBBF24" />
                    <stop offset="100%" stopColor="#A3E635" />
                  </linearGradient>
                  <filter id="pmRecapGlowBlur" x="-25%" y="-5%" width="150%" height="110%">
                    <feGaussianBlur stdDeviation="10" />
                  </filter>
                </defs>

                {/* Faint guide path ahead */}
                <path
                  d={ribbon.d}
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="3"
                  strokeDasharray="6 12"
                />

                {/* Wide luminous outer aura illuminated as you scroll */}
                <path
                  ref={glowPathRef}
                  d={ribbon.d}
                  fill="none"
                  stroke="url(#pmRecapRibbonGrad)"
                  strokeWidth="16"
                  strokeLinecap="round"
                  filter="url(#pmRecapGlowBlur)"
                  opacity="0.78"
                />

                {/* Crisp luminous core filament */}
                <path
                  ref={corePathRef}
                  d={ribbon.d}
                  fill="none"
                  stroke="url(#pmRecapRibbonGrad)"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />

                {/* Milestone glowing nodes along the winding path */}
                {ribbon.nodes.map((pt, i) => (
                  <circle
                    key={slides[i] ?? i}
                    ref={(el) => {
                      nodeCircleRefs.current[i] = el;
                    }}
                    cx={pt.x}
                    cy={pt.y}
                    r="8"
                    fill="#FFFFFF"
                    stroke={CHAPTER_META[slides[i] ?? 'intro'].accent}
                    strokeWidth="4"
                    style={{ opacity: i === 0 ? 1 : 0.25, transition: 'opacity 300ms ease' }}
                  />
                ))}

                {/* Travelling radiant light orb riding the curve at your exact scroll position */}
                <g ref={orbGroupRef} transform={`translate(${ribbon.nodes[0]?.x ?? 500}, ${ribbon.nodes[0]?.y ?? 200})`}>
                  <circle r="24" fill="rgba(192,132,252,0.34)" filter="url(#pmRecapGlowBlur)" />
                  <circle r="9" fill="#FFFFFF" />
                </g>
              </svg>
            )}

            {/* Continuous Flowing Milestones */}
            {slides.map((id, idx) => (
              <section
                key={id}
                data-recap-section={idx}
                className="relative z-10 flex w-full items-center justify-center"
                style={{ height: slides.length <= 1 ? '100vh' : `${SECTION_H}px` }}
              >
                <MagicalMilestone
                  slideId={id}
                  summary={recapSummary}
                  slideCount={slides.length}
                  index={idx}
                  isDesktop={true}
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

          {/* Right-side route navigation rail */}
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
        </div>
      ) : (
        /* ── MOBILE: TIKTOK-STYLE VERTICAL SCROLL-SNAP WITH MAGICAL 3D DEPTH ── */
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
                <MagicalMilestone
                  slideId={id}
                  summary={recapSummary}
                  slideCount={slides.length}
                  index={idx}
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
