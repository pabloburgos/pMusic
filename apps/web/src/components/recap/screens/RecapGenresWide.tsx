import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import type { RecapScreenSharedProps } from '../recap-motion.ts';

export type RecapGenresWideProps = RecapScreenSharedProps & {
  inkTone?: 'dark' | 'light';
};

const GENRE_PILL_STYLES = [
  { bg: '#10E89A', fg: '#04120B' },
  { bg: '#FF3D8B', fg: '#FFFFFF' },
  { bg: '#22D3EE', fg: '#04141D' },
  { bg: '#F59E0B', fg: '#170E0A' },
  { bg: '#C084FC', fg: '#0E0717' },
] as const;

/**
 * Pantalla 4 (16:9 Panorámica): Espectro Sonoro con cápsulas proporcionales orgánicas.
 * Sin tablas ni cajas oscuras: el género #1 manda a la izquierda y las cápsulas flotan a la derecha.
 */
export const RecapGenresWide: React.FC<RecapGenresWideProps> = ({
  summary,
  beatProgress,
  isPaused,
  reducedMotion,
  onNext,
}) => {
  const genres = summary.topGenres.slice(0, 5);
  const topGenre = genres[0];
  const maxPct = Math.max(1, topGenre?.percent ?? 1);
  const safeBeat = reducedMotion || isPaused ? 0 : Math.min(1, Math.max(0, beatProgress));

  if (!summary.hasClassifiedGenres || genres.length === 0) {
    return (
      <div
        data-testid="recap-screen-genres"
        className="mx-auto flex max-w-xl flex-col items-center px-8 text-center text-white"
      >
        <p className="pm-recap-display-font text-sm font-semibold text-[#10E89A]">
          Espectro sonoro
        </p>
        <h2 className="pm-recap-hero-font mt-2 text-4xl font-extrabold">
          Tu mezcla es demasiado libre para etiquetarse
        </h2>
        <button
          type="button"
          onClick={onNext}
          className="pm-recap-pressable pm-recap-display-font mt-6 inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#04120B]"
        >
          <span>Continuar</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="recap-screen-genres"
      className="mx-auto grid w-full max-w-[1440px] grid-cols-12 items-center gap-10 px-10 text-white lg:gap-14 lg:px-16"
    >
      {/* ── COLUMNA IZQUIERDA (Cols 1-5): Género #1 gigante ── */}
      <div className="col-span-5 flex flex-col items-start text-left">
        <span className="pm-recap-display-font inline-flex items-center rounded-full bg-[#10E89A] px-3.5 py-1 text-sm font-semibold text-[#04120B]">
          Tu espectro sonoro
        </span>

        <h2
          className="pm-recap-hero-font mt-4 break-words font-extrabold tracking-[-0.03em] text-white"
          style={{
            fontSize: 'clamp(2.8rem, 5.2vw, 4.8rem)',
            lineHeight: 0.94,
          }}
        >
          {topGenre!.genre}
        </h2>

        <p className="pm-recap-editorial-font mt-3 text-xl font-semibold text-[#10E89A]">
          {topGenre!.percent}% de tu tiempo clasificado · {topGenre!.minutes.toLocaleString('es-ES')} min
        </p>

        <p className="pm-recap-body-font mt-3 text-xs font-medium text-white/70">
          Basado en tus géneros catalogados e inferidos.
        </p>

        <button
          type="button"
          onClick={onNext}
          className="pm-recap-pressable pm-recap-display-font mt-8 inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-full bg-white px-7 py-3 text-base font-semibold text-[#04120B] hover:bg-white/92 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <span>Siguiente capítulo</span>
          <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
        </button>
      </div>

      {/* ── COLUMNA DERECHA (Cols 6-12): Acordeón orgánico de cápsulas proporcionales ── */}
      <div className="col-span-7 flex flex-col gap-3.5">
        {genres.map((g, idx) => {
          const widthRatio = Math.max(0.38, g.percent / maxPct);
          const styleSpec = GENRE_PILL_STYLES[idx % GENRE_PILL_STYLES.length]!;
          const pulseScale = idx === 0 ? 1 + safeBeat * 0.025 : 1;

          return (
            <motion.div
              key={g.genre}
              initial={reducedMotion ? false : { opacity: 0, x: 28 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                duration: reducedMotion ? 0.14 : 0.36,
                delay: reducedMotion ? 0 : idx * 0.06,
                ease: [0.23, 1, 0.32, 1],
              }}
              className="flex items-center gap-4"
            >
              <span className="pm-recap-hero-font w-7 shrink-0 text-right text-2xl font-extrabold text-white/65">
                {idx + 1}
              </span>

              <div
                className="flex min-h-[54px] items-center justify-between gap-4 rounded-full px-6 py-2.5"
                style={{
                  width: `${Math.round(widthRatio * 100)}%`,
                  backgroundColor: styleSpec.bg,
                  color: styleSpec.fg,
                  transform: `scale(${pulseScale.toFixed(4)})`,
                  transformOrigin: 'left center',
                  transition: reducedMotion ? 'none' : 'transform 140ms var(--ease-recap-out)',
                }}
              >
                <span className="pm-recap-display-font truncate text-base font-bold lg:text-lg">
                  {g.genre}
                </span>
                <span className="shrink-0 font-mono text-sm font-bold tabular-nums">
                  {g.percent}% · {g.minutes}m
                </span>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
};
