import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { TrackArtwork } from '../../TrackArtwork.tsx';
import type { RecapScreenSharedProps } from '../recap-motion.ts';

export type RecapTopArtistWideProps = RecapScreenSharedProps & {
  inkTone?: 'dark' | 'light';
};

function formatFirstMonthYear(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
}

/**
 * Pantalla 8 (16:9 Panorámica): Artista #1 (Monolito Editorial) sobre ámbar/dorado/carmesí (#260B07).
 * Retrato circular monumental con anillos térmicos 2D + nombre tipográfico amplio sin cajas.
 */
export const RecapTopArtistWide: React.FC<RecapTopArtistWideProps> = ({
  summary,
  beatProgress,
  isPaused,
  reducedMotion,
  onNext,
}) => {
  const artist1 = summary.topArtists[0] ?? null;

  if (!artist1) {
    return (
      <div
        data-testid="recap-screen-top-artist"
        className="mx-auto flex max-w-xl flex-col items-center px-8 text-center text-white"
      >
        <h2 className="pm-recap-hero-font text-4xl font-extrabold">Sin artista #1</h2>
        <button
          type="button"
          onClick={onNext}
          className="pm-recap-pressable mt-6 inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#1A0A04]"
        >
          <span>Continuar</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const sinceLabel = formatFirstMonthYear(artist1.firstListenAt);
  const safeBeat = reducedMotion || isPaused ? 0 : Math.min(1, Math.max(0, beatProgress));
  const ringScale = 1 + safeBeat * 0.08;

  return (
    <div
      data-testid="recap-screen-top-artist"
      className="mx-auto grid w-full max-w-[1440px] grid-cols-12 items-center gap-10 px-10 text-white lg:gap-14 lg:px-16"
    >
      {/* ── COLUMNA IZQUIERDA (Cols 1-5): Retrato circular monumental con anillos 2D ── */}
      <div className="relative col-span-5 flex items-center justify-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute flex items-center justify-center"
          style={{
            transform: `scale(${ringScale.toFixed(4)})`,
            transition: reducedMotion ? 'none' : 'transform 130ms var(--ease-recap-out)',
          }}
        >
          <div className="h-[430px] w-[430px] rounded-full border border-[#FFB703]/35" />
          <div className="absolute h-[375px] w-[375px] rounded-full border-2 border-[#FB5607]/45" />
        </div>

        <motion.div
          initial={reducedMotion ? false : { opacity: 0, scale: 0.93 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: reducedMotion ? 0.14 : 0.42, ease: [0.23, 1, 0.32, 1] }}
          className="relative overflow-hidden rounded-full border-4 border-[#FFB703] bg-[#360D09]"
          style={{
            width: 'min(40vh, 340px)',
            height: 'min(40vh, 340px)',
          }}
        >
          <TrackArtwork
            src={artist1.thumbnailUrl}
            alt={artist1.title}
            artistName={artist1.title}
            variant="nowplaying"
            loading="eager"
            className="h-full w-full"
            imgClassName="h-full w-full object-cover"
          />
        </motion.div>
      </div>

      {/* ── COLUMNA DERECHA (Cols 6-12): Monolito editorial abierto ── */}
      <div className="col-span-7 flex flex-col items-start text-left">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="pm-recap-display-font inline-flex items-center rounded-full bg-[#FFB703] px-3.5 py-1 text-sm font-semibold text-[#1A0A04]">
            Tu artista #1
          </span>
          {sinceLabel && (
            <span className="rounded-full bg-white/14 px-3.5 py-1 text-xs font-semibold text-white">
              Contigo desde {sinceLabel}
            </span>
          )}
        </div>

        <h2
          className="pm-recap-editorial-font mt-4 line-clamp-2 font-extrabold tracking-[-0.03em] text-white"
          style={{
            fontSize: 'clamp(3rem, 6vw, 5.6rem)',
            lineHeight: 0.94,
          }}
        >
          {artist1.title}
        </h2>

        {artist1.topTrackTitle && (
          <p className="pm-recap-body-font mt-3 text-xl font-semibold text-white/84">
            Tema que más sonó: <span className="text-[#FFB703]">{artist1.topTrackTitle}</span>
          </p>
        )}

        <div className="mt-7 flex flex-wrap items-center gap-8 border-t border-white/22 pt-5">
          <div>
            <div className="pm-recap-hero-font text-5xl font-extrabold tabular-nums text-[#FFB703] lg:text-6xl">
              {(artist1.exactMinutes ?? artist1.minutes).toLocaleString('es-ES')} min
            </div>
            <div className="text-xs font-semibold text-white/78">escuchados juntos</div>
          </div>

          <div className="h-11 w-px bg-white/22" aria-hidden="true" />

          <div>
            <div className="pm-recap-hero-font text-5xl font-extrabold tabular-nums text-white lg:text-6xl">
              {artist1.plays.toLocaleString('es-ES')}
            </div>
            <div className="text-xs font-semibold text-white/78">
              {artist1.plays === 1 ? 'reproducción' : 'reproducciones'}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onNext}
          className="pm-recap-pressable pm-recap-display-font mt-8 inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-full bg-white px-7 py-3 text-base font-semibold text-[#1A0A04] hover:bg-white/92 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <span>Ver tus artistas top</span>
          <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
