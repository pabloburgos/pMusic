import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { TrackArtwork } from '../../TrackArtwork.tsx';
import type { RecapScreenSharedProps } from '../recap-motion.ts';

export type RecapTopArtistsWideProps = RecapScreenSharedProps & {
  inkTone?: 'dark' | 'light';
};

const RANK_HALO_COLORS = ['#00E5FF', '#2DD4BF', '#60A5FA', '#A78BFA', '#F472B6'] as const;

/**
 * Pantalla 9 (16:9 Panorámica): Alineación Top Artistas sobre olas cian/cobalto (#06193D).
 * Fila horizontal abierta de retratos circulares flotando directamente sobre una línea de pulso (cero cajas).
 */
export const RecapTopArtistsWide: React.FC<RecapTopArtistsWideProps> = ({
  summary,
  reducedMotion,
  onNext,
}) => {
  const artists = summary.topArtists.slice(0, 5);

  return (
    <div
      data-testid="recap-screen-top-artists"
      className="mx-auto flex w-full max-w-[1440px] flex-col px-10 text-white lg:px-16"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="pm-recap-display-font inline-flex items-center rounded-full bg-[#00E5FF] px-3.5 py-1 text-sm font-semibold text-[#04142B]">
            Tu alineación sonora
          </span>
          <h2
            className="pm-recap-hero-font mt-3 font-extrabold tracking-[-0.03em] text-white"
            style={{
              fontSize: 'clamp(2.4rem, 4.5vw, 4rem)',
              lineHeight: 0.96,
            }}
          >
            Los artistas que marcaron tu {summary.periodLabel}
          </h2>
        </div>

        <button
          type="button"
          onClick={onNext}
          className="pm-recap-pressable pm-recap-display-font inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-full bg-white px-7 py-3 text-base font-semibold text-[#04142B] hover:bg-white/92 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <span>Tus álbumes</span>
          <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
        </button>
      </div>

      {/* Fila panorámica de retratos circulares sin tarjetas de caja */}
      <div className="relative mt-10">
        {/* Línea conectora horizontal sutil detrás de los retratos */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-20 right-12 left-12 h-0.5 bg-white/18"
        />

        <div
          className="relative grid gap-6"
          style={{
            gridTemplateColumns: `repeat(${Math.max(1, artists.length)}, minmax(0, 1fr))`,
          }}
        >
          {artists.map((a, idx) => {
            const halo = RANK_HALO_COLORS[idx % RANK_HALO_COLORS.length]!;
            return (
              <motion.div
                key={a.key}
                initial={reducedMotion ? false : { opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: reducedMotion ? 0.14 : 0.36,
                  delay: reducedMotion ? 0 : idx * 0.06,
                  ease: [0.23, 1, 0.32, 1],
                }}
                className="flex flex-col items-center text-center"
              >
                <div className="relative">
                  <div
                    className="h-36 w-36 overflow-hidden rounded-full border-4 bg-[#071D49] lg:h-40 lg:w-40"
                    style={{ borderColor: halo }}
                  >
                    <TrackArtwork
                      src={a.thumbnailUrl}
                      alt={a.title}
                      artistName={a.title}
                      variant="card"
                      className="h-full w-full"
                      imgClassName="h-full w-full object-cover"
                    />
                  </div>
                  <span
                    className="pm-recap-hero-font absolute -top-2 -left-2 flex h-10 w-10 items-center justify-center rounded-full text-lg font-extrabold text-[#04142B]"
                    style={{ backgroundColor: halo }}
                  >
                    #{idx + 1}
                  </span>
                </div>

                <h3 className="pm-recap-display-font mt-4 line-clamp-1 text-xl font-bold text-white">
                  {a.title}
                </h3>

                <p className="mt-1 font-mono text-sm font-semibold tabular-nums" style={{ color: halo }}>
                  {a.minutes.toLocaleString('es-ES')} min
                </p>

                <p className="text-xs font-medium text-white/75">
                  {a.plays.toLocaleString('es-ES')} {a.plays === 1 ? 'escucha' : 'escuchas'}
                </p>
              </motion.div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
