import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  getRecapInitials,
  RECAP_EASE_OUT,
  recapLevelItemVariants,
  type RecapScreenSharedProps,
  useRecapCoverUrl,
} from '../recap-motion.ts';

const TopTrackRow: React.FC<{
  trackKey: string;
  rank: number;
  title: string;
  artist: string;
  plays: number;
  rawThumb?: string;
  reducedMotion: boolean;
}> = ({ trackKey, rank, title, artist, plays, rawThumb, reducedMotion }) => {
  const coverUrl = useRecapCoverUrl(trackKey, rawThumb);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [coverUrl, trackKey]);

  const isFirst = rank === 1;

  return (
    <motion.li
      initial={
        reducedMotion
          ? { opacity: 1 }
          : { opacity: 0, transform: 'translate3d(-18px, 0px, 0px)' }
      }
      animate={{ opacity: 1, transform: 'translate3d(0px, 0px, 0px)' }}
      transition={
        reducedMotion
          ? { duration: 0.16 }
          : { duration: 0.34, delay: (rank - 1) * 0.055, ease: RECAP_EASE_OUT }
      }
      className="flex items-center justify-between gap-3 border-b border-white/14 py-2.5 last:border-b-0"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={`pm-recap-hero-font w-7 shrink-0 text-center leading-none font-extrabold tabular-nums ${
            isFirst ? 'text-[34px] text-[#EC4899]' : 'text-[24px] text-[#22D3EE]'
          }`}
        >
          {rank}
        </span>

        <div
          className={`shrink-0 overflow-hidden rounded-[12px] bg-[#1E1154] ${
            isFirst ? 'h-13 w-13 ring-2 ring-[#EC4899]/70' : 'h-11 w-11 ring-1 ring-white/20'
          }`}
        >
          {coverUrl && !failed ? (
            <img
              src={coverUrl}
              alt={title}
              onError={() => setFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs font-extrabold text-white">
              {getRecapInitials(title)}
            </div>
          )}
        </div>

        <div className="min-w-0">
          <p
            className={`pm-recap-display-font truncate leading-tight font-bold text-white ${
              isFirst ? 'text-[18px]' : 'text-[16px]'
            }`}
          >
            {title}
          </p>
          <p className="pm-recap-body-font truncate text-[13px] font-medium text-white/78">
            {artist}
          </p>
        </div>
      </div>

      <div className="shrink-0 text-right">
        <span className="pm-recap-hero-font tabular-nums text-[22px] leading-none font-extrabold text-white">
          {plays}
        </span>
        <span className="block text-[11px] font-semibold text-white/65">rep.</span>
      </div>
    </motion.li>
  );
};

/**
 * Pantalla 7 (9:16 móvil): Escalera Editorial Top Canciones (#1..#5) a sangre sobre magenta/índigo.
 * Cero cajas de tablero; filas abiertas con divisores finos.
 */
export const RecapTopTracksMobile: React.FC<RecapScreenSharedProps> = ({
  summary,
  tracksById,
  reducedMotion,
}) => {
  const items = summary.topTracks.slice(0, 5);

  return (
    <section
      data-recap-mobile="top-tracks"
      aria-label="Tus canciones más escuchadas"
      className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-5 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-white select-none"
    >
      {/* Nivel 1: Titular póster */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0, reducedMotion }}
      >
        <span className="pm-recap-display-font text-[14px] font-semibold text-[#EC4899]">
          Tu rotación principal
        </span>
        <h2 className="pm-recap-hero-font mt-0.5 text-[clamp(2.1rem,9.5vw,2.85rem)] leading-[0.88] font-extrabold tracking-[-0.03em] text-white">
          Top {items.length} canciones
        </h2>
      </motion.div>

      {/* Nivel 2: Escalera abierta sin cajas */}
      <ol className="my-auto flex flex-col">
        {items.map((item, idx) => {
          const matched = tracksById[item.key];
          return (
            <TopTrackRow
              key={item.key}
              trackKey={item.key}
              rank={idx + 1}
              title={item.title}
              artist={item.subtitle || matched?.artists?.[0]?.name || 'Artista'}
              plays={item.plays}
              rawThumb={item.thumbnailUrl ?? matched?.thumbnailUrl}
              reducedMotion={reducedMotion}
            />
          );
        })}
      </ol>

      {/* Nivel 3: Remate */}
      <motion.p
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0.16, reducedMotion }}
        className="pm-recap-body-font text-center text-[13px] font-medium text-white/78"
      >
        Ordenadas por escuchas reales en {summary.periodLabel}
      </motion.p>
    </section>
  );
};
