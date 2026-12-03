import React from 'react';
import { motion } from 'framer-motion';
import {
  RECAP_EASE_OUT,
  recapLevelItemVariants,
  type RecapScreenSharedProps,
} from '../recap-motion.ts';

const GENRE_BAND_COLORS = [
  { bg: '#10E89A', text: '#04120B' },
  { bg: '#FF3D8B', text: '#FFFFFF' },
  { bg: '#22D3EE', text: '#041621' },
  { bg: '#C084FC', text: '#0E0717' },
  { bg: '#FFC43D', text: '#170E0A' },
] as const;

/**
 * Pantalla 4 (9:16 móvil): Espectro Sonoro — Bandas y cápsulas orgánicas proporcionales.
 * Cero cajas de tabla; proporciones reales sumando 100% sobre fondo #120A2E.
 */
export const RecapGenresMobile: React.FC<RecapScreenSharedProps> = ({
  summary,
  beatProgress,
  isPaused,
  reducedMotion,
}) => {
  const genres = summary.topGenres.slice(0, 5);
  const topPercent = Math.max(1, genres[0]?.percent ?? 1);
  const activeBeat = !isPaused && !reducedMotion ? Math.min(1, Math.max(0, beatProgress)) : 0;

  return (
    <section
      data-recap-mobile="genres"
      data-recap-paused={isPaused || reducedMotion ? 'true' : 'false'}
      aria-label="Tus géneros principales"
      className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-5 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-white select-none"
    >
      {/* Nivel 1: Contexto + Titular globo */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0, reducedMotion }}
        className="flex flex-col items-start"
      >
        <span className="pm-recap-display-font text-[14px] font-semibold text-[#10E89A]">
          Espectro sonoro
        </span>
        <h2 className="pm-recap-hero-font mt-0.5 text-[clamp(2.1rem,9.5vw,2.85rem)] leading-[0.9] font-extrabold tracking-[-0.03em] text-white">
          Así vibró tu año
        </h2>
      </motion.div>

      {/* Nivel 2: Pila orgánica de cápsulas globo proporcionales */}
      <div className="flex flex-1 flex-col justify-center gap-3 py-4">
        {genres.map((item, idx) => {
          const band = GENRE_BAND_COLORS[idx % GENRE_BAND_COLORS.length]!;
          const relRatio =
            genres.length <= 1 ? 1 : Math.min(1, 0.74 + (item.percent / topPercent) * 0.26);
          const beatPulse = idx === 0 ? 1 + activeBeat * 0.025 : 1;

          return (
            <motion.div
              key={item.genre}
              initial={
                reducedMotion
                  ? { opacity: 1 }
                  : { opacity: 0, transform: 'translate3d(-20px, 0px, 0px)' }
              }
              animate={{ opacity: 1, transform: 'translate3d(0px, 0px, 0px)' }}
              transition={
                reducedMotion
                  ? { duration: 0.16 }
                  : { duration: 0.42, delay: idx * 0.06, ease: RECAP_EASE_OUT }
              }
              className="flex flex-col items-start"
            >
              <div
                className="flex items-center justify-between gap-2.5 rounded-full px-4 transition-transform duration-150"
                style={{
                  width: `${Math.round(relRatio * 100)}%`,
                  minHeight: idx === 0 ? '62px' : idx === 1 ? '52px' : '46px',
                  backgroundColor: band.bg,
                  color: band.text,
                  transform: `translate3d(0, 0, 0) scale(${beatPulse.toFixed(4)})`,
                }}
              >
                <span
                  className={`truncate font-extrabold ${
                    idx === 0
                      ? 'pm-recap-hero-font text-[18px]'
                      : 'pm-recap-display-font text-[15px]'
                  }`}
                >
                  {item.genre}
                </span>
                <span className="pm-recap-hero-font shrink-0 tabular-nums text-[18px] font-extrabold">
                  {item.percent}%
                </span>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Nivel 3: Micro-nota honesta */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0.18, reducedMotion }}
        className="flex items-center justify-between border-t border-white/16 pt-3 text-left"
      >
        <p className="pm-recap-body-font text-[13px] font-medium text-white/78">
          Basado en tus géneros catalogados e inferidos
        </p>
        {genres[0] && (
          <span className="pm-recap-display-font shrink-0 text-[13px] font-bold text-[#10E89A]">
            {genres[0].plays} esc.
          </span>
        )}
      </motion.div>
    </section>
  );
};
