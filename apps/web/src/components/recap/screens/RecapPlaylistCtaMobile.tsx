import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, ListMusic, Loader2 } from 'lucide-react';
import {
  getRecapInitials,
  RECAP_EASE_OUT,
  recapLevelItemVariants,
  type RecapPlaylistCtaProps,
  useRecapCoverUrl,
} from '../recap-motion.ts';

const FanCoverCard: React.FC<{
  trackKey: string;
  title: string;
  rawThumb?: string;
  rotateDeg: number;
  offsetX: number;
  offsetY: number;
  zIndex: number;
  reducedMotion: boolean;
}> = ({ trackKey, title, rawThumb, rotateDeg, offsetX, offsetY, zIndex, reducedMotion }) => {
  const coverUrl = useRecapCoverUrl(trackKey, rawThumb);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [coverUrl, trackKey]);

  return (
    <motion.div
      initial={
        reducedMotion
          ? { opacity: 1 }
          : {
              opacity: 0,
              transform: `translate3d(${offsetX}px, ${offsetY + 14}px, 0px) rotate(0deg) scale(0.94)`,
            }
      }
      animate={{
        opacity: 1,
        transform: `translate3d(${offsetX}px, ${offsetY}px, 0px) rotate(${rotateDeg}deg) scale(1)`,
      }}
      transition={
        reducedMotion
          ? { duration: 0.16 }
          : { duration: 0.45, delay: zIndex * 0.06, ease: RECAP_EASE_OUT }
      }
      style={{ zIndex }}
      className="absolute h-32 w-32 overflow-hidden rounded-[22px] border-2 border-white/30 bg-[#270F5C]"
    >
      {coverUrl && !failed ? (
        <img
          src={coverUrl}
          alt={title}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#A855F7] to-[#22D3EE] text-2xl font-extrabold text-white">
          {getRecapInitials(title)}
        </div>
      )}
    </motion.div>
  );
};

/**
 * Pantalla 13 (9:16 móvil): Tu Banda Sonora Recap — Abanico de carátulas sobre cinta neón #14092E.
 * Botón táctil >= 48px "Guardar playlist Top" + acceso directo al resumen.
 */
export const RecapPlaylistCtaMobile: React.FC<RecapPlaylistCtaProps> = ({
  summary,
  tracksById,
  reducedMotion,
  onSaveTopPlaylist,
  playlistSavedState,
  onNext,
}) => {
  const fanTracks = summary.topTracks.slice(0, 4);
  const playlistCount = Math.min(10, summary.topTracks.length);

  const fanOffsets = [
    { rot: -10, x: -56, y: 10 },
    { rot: -3, x: -18, y: -4 },
    { rot: 5, x: 22, y: 2 },
    { rot: 12, x: 58, y: 14 },
  ];

  const btnLabel =
    playlistSavedState === 'saving'
      ? 'Guardando playlist…'
      : playlistSavedState === 'saved'
        ? 'Guardada en tu biblioteca'
        : playlistSavedState === 'error'
          ? 'Reintentar guardar playlist'
          : 'Guardar playlist Top';

  return (
    <section
      data-recap-mobile="playlist-cta"
      aria-label="Guardar tu playlist Recap"
      className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-6 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-white select-none"
    >
      {/* Nivel 1 */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0, reducedMotion }}
        className="flex flex-col items-center text-center"
      >
        <span className="pm-recap-display-font text-[14px] font-bold text-[#C8FF32]">
          Tu banda sonora
        </span>
        <h2 className="pm-recap-hero-font mt-0.5 max-w-[14ch] text-[clamp(2.1rem,9.5vw,2.9rem)] leading-[0.88] font-extrabold tracking-[-0.03em] text-white">
          Llévate tu {summary.periodLabel} contigo
        </h2>
      </motion.div>

      {/* Nivel 2: Abanico 2D de carátulas flotando */}
      <div className="relative flex flex-1 flex-col items-center justify-center">
        <div className="relative flex h-44 w-full items-center justify-center">
          {fanTracks.map((item, idx) => {
            const matched = tracksById[item.key];
            const pos = fanOffsets[idx % fanOffsets.length]!;
            return (
              <FanCoverCard
                key={item.key}
                trackKey={item.key}
                title={item.title}
                rawThumb={item.thumbnailUrl ?? matched?.thumbnailUrl}
                rotateDeg={pos.rot}
                offsetX={pos.x}
                offsetY={pos.y}
                zIndex={idx + 1}
                reducedMotion={reducedMotion}
              />
            );
          })}
        </div>

        <p className="pm-recap-body-font mt-4 max-w-[28ch] text-center text-[15px] leading-[1.45] font-medium text-white/88">
          Tus{' '}
          <span className="font-bold text-[#C8FF32]">
            {playlistCount} {playlistCount === 1 ? 'canción más repetida' : 'canciones más repetidas'}
          </span>{' '}
          listas en una playlist propia.
        </p>
      </div>

      {/* Nivel 3: Acción primaria >= 48px */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0.12, reducedMotion }}
        className="flex flex-col items-center gap-2.5"
      >
        <button
          type="button"
          data-recap-interactive="true"
          disabled={playlistSavedState === 'saving' || playlistSavedState === 'saved' || playlistCount === 0}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            void onSaveTopPlaylist();
          }}
          className="pm-recap-pressable inline-flex min-h-[48px] min-w-[236px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[#C8FF32] px-7 py-2.5 text-[15px] font-extrabold text-[#0B1404] touch-manipulation disabled:cursor-default disabled:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          {playlistSavedState === 'saving' ? (
            <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
          ) : playlistSavedState === 'saved' ? (
            <Check className="h-4.5 w-4.5" aria-hidden="true" />
          ) : (
            <ListMusic className="h-4.5 w-4.5" aria-hidden="true" />
          )}
          <span>{btnLabel}</span>
        </button>

        <button
          type="button"
          data-recap-interactive="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onNext();
          }}
          className="pm-recap-pressable inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full px-5 py-2 text-[14px] font-semibold text-white/88 hover:text-white touch-manipulation"
        >
          <span>Ir al póster final</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </motion.div>
    </section>
  );
};
