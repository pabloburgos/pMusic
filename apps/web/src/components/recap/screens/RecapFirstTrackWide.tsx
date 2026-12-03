import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, CalendarClock } from 'lucide-react';
import { splitArtistCreditsForRecap } from '../../../lib/recap-stats.ts';
import { TrackArtwork } from '../../TrackArtwork.tsx';
import type { RecapScreenSharedProps } from '../recap-motion.ts';

export type RecapFirstTrackWideProps = RecapScreenSharedProps & {
  inkTone?: 'dark' | 'light';
};

function formatFirstDateParts(iso: string): { dateStr: string; timeStr: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { dateStr: 'Inicio del periodo', timeStr: '' };
  }
  const dateStr = d.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'long',
  });
  const timeStr = d.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return { dateStr, timeStr };
}

/**
 * Pantalla 2 (16:9 Panorámica): Primera Chispa sobre crema cálido (#FFF4E4) con tinta oscura.
 * Sello cronológico circular + carátula protagonista a la izquierda; título y fecha real a sangre a la derecha.
 */
export const RecapFirstTrackWide: React.FC<RecapFirstTrackWideProps> = ({
  summary,
  tracksById,
  beatProgress,
  isPaused,
  reducedMotion,
  onNext,
}) => {
  const ft = summary.firstTrack;

  const { dateStr, timeStr } = useMemo(
    () => (ft ? formatFirstDateParts(ft.playedAt) : { dateStr: '', timeStr: '' }),
    [ft]
  );

  if (!ft) {
    return (
      <div
        data-testid="recap-screen-first-track"
        className="mx-auto flex max-w-xl flex-col items-center px-8 text-center text-[#170E0A]"
      >
        <p className="pm-recap-display-font text-sm font-semibold text-[#C84230]">
          Tu primera chispa
        </p>
        <h2 className="pm-recap-hero-font mt-2 text-4xl font-extrabold">
          Todavía sin registro inicial
        </h2>
        <button
          type="button"
          onClick={onNext}
          className="pm-recap-pressable pm-recap-display-font mt-6 inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full bg-[#170E0A] px-6 py-3 text-sm font-semibold text-[#FFFDF9]"
        >
          <span>Continuar</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const matchedTrack = tracksById[ft.trackId];
  const coverUrl = ft.thumbnailUrl ?? matchedTrack?.thumbnailHighUrl ?? matchedTrack?.thumbnailUrl;
  const artists = splitArtistCreditsForRecap(ft.artist);
  const safeBeat = reducedMotion || isPaused ? 0 : Math.min(1, Math.max(0, beatProgress));

  return (
    <div
      data-testid="recap-screen-first-track"
      className="mx-auto grid w-full max-w-[1440px] grid-cols-12 items-center gap-10 px-10 text-[#170E0A] lg:gap-14 lg:px-16"
    >
      {/* ── COLUMNA IZQUIERDA (Cols 1-5): Carátula + Sello circular cronológico ── */}
      <div className="relative col-span-5 flex items-center justify-center">
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: reducedMotion ? 0.14 : 0.42, ease: [0.23, 1, 0.32, 1] }}
          className="relative"
        >
          {/* Aro térmico plano detrás */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-5 rounded-[38px] border-2 border-[#FF6B57]/55"
            style={{
              transform: `scale(${(1 + safeBeat * 0.04).toFixed(4)})`,
              transition: reducedMotion ? 'none' : 'transform 140ms var(--ease-recap-out)',
            }}
          />

          <div
            className="relative overflow-hidden rounded-[32px] border-2 border-[#170E0A]/18 bg-[#FFE4C7]"
            style={{
              width: 'min(42vh, 380px)',
              height: 'min(42vh, 380px)',
            }}
          >
            <TrackArtwork
              trackId={ft.trackId}
              src={coverUrl}
              alt={ft.title}
              title={ft.title}
              artistName={ft.artist}
              variant="nowplaying"
              loading="eager"
              className="h-full w-full"
              imgClassName="h-full w-full object-cover"
            />
          </div>

          {/* Sello temporal circular 2D */}
          <div className="absolute -right-5 -bottom-5 flex h-28 w-28 flex-col items-center justify-center rounded-full bg-[#170E0A] p-2 text-center text-[#FFF4E4]">
            <CalendarClock className="h-4 w-4 text-[#FFB076]" aria-hidden="true" />
            <span className="mt-1 font-mono text-sm font-bold leading-none tabular-nums">
              {timeStr || 'PLAY'}
            </span>
            <span className="mt-1 text-[10px] font-medium capitalize text-[#FFF4E4]/80">
              {dateStr}
            </span>
          </div>
        </motion.div>
      </div>

      {/* ── COLUMNA DERECHA (Cols 6-12): Tipografía editorial abierta con tinta oscura ── */}
      <div className="col-span-7 flex flex-col items-start text-left">
        <span className="pm-recap-display-font inline-flex items-center rounded-full bg-[#FF6B57] px-3.5 py-1 text-sm font-semibold text-[#FFFDF9]">
          Tu primera chispa
        </span>

        <p className="pm-recap-editorial-font mt-4 text-lg font-semibold text-[#170E0A]/78 lg:text-xl">
          {summary.startedFromLabel
            ? `La primera que sonó (${summary.startedFromLabel})`
            : `La primera canción que abrió tu ${summary.periodLabel}`}
        </p>

        <h2
          className="pm-recap-hero-font mt-2 line-clamp-2 font-extrabold tracking-[-0.03em] text-[#170E0A]"
          style={{
            fontSize: 'clamp(2.5rem, 4.8vw, 4.4rem)',
            lineHeight: 0.96,
          }}
        >
          {ft.title}
        </h2>

        <p className="pm-recap-editorial-font mt-2.5 text-2xl font-bold text-[#170E0A]/80">
          {artists.join(' · ')}
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-6 border-t border-[#170E0A]/18 pt-5 font-mono text-sm font-semibold text-[#170E0A]/82">
          <span className="capitalize">{dateStr}</span>
          {timeStr && (
            <>
              <span className="h-4 w-px bg-[#170E0A]/22" aria-hidden="true" />
              <span className="tabular-nums">{timeStr} h</span>
            </>
          )}
          {ft.album && (
            <>
              <span className="h-4 w-px bg-[#170E0A]/22" aria-hidden="true" />
              <span className="font-sans">{ft.album}</span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onNext}
          className="pm-recap-pressable pm-recap-display-font mt-8 inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-full bg-[#170E0A] px-7 py-3 text-base font-semibold text-[#FFFDF9] hover:bg-[#170E0A]/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#170E0A]"
        >
          <span>¿Cuánto tiempo fue?</span>
          <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
