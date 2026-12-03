import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import {
  getRecapInitials,
  recapLevelItemVariants,
  type RecapScreenSharedProps,
  useRecapCoverUrl,
} from '../recap-motion.ts';

function formatFirstTrackDate(iso: string): { dateLabel: string; timeLabel: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { dateLabel: 'Inicio', timeLabel: '--:--' };
  }
  const day = String(d.getDate()).padStart(2, '0');
  const month = d
    .toLocaleDateString('es-ES', { month: 'short' })
    .replace('.', '')
    .toUpperCase();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return { dateLabel: `${day} ${month}`, timeLabel: `${hh}:${mm}` };
}

/**
 * Pantalla 2 (9:16 móvil): La Primera Chispa — Tinta oscura sobre crema cálido #FFF4E4.
 * Sello circular de fecha/hora + disco plano asomando + tipografía abierta sin cajas.
 */
export const RecapFirstTrackMobile: React.FC<RecapScreenSharedProps> = ({
  summary,
  tracksById,
  accentColor,
  beatProgress,
  isPaused,
  reducedMotion,
}) => {
  const firstTrack = summary.firstTrack;
  const matched = firstTrack ? tracksById[firstTrack.trackId] : undefined;
  const resolvedCover = useRecapCoverUrl(
    firstTrack?.trackId,
    firstTrack?.thumbnailUrl ?? matched?.thumbnailUrl
  );
  const [coverFailed, setCoverFailed] = useState(false);

  useEffect(() => {
    setCoverFailed(false);
  }, [resolvedCover, firstTrack?.trackId]);

  const stamp = useMemo(
    () => (firstTrack ? formatFirstTrackDate(firstTrack.playedAt) : { dateLabel: '', timeLabel: '' }),
    [firstTrack]
  );

  const activeBeat = !isPaused && !reducedMotion ? Math.min(1, Math.max(0, beatProgress)) : 0;
  const stampScale = 1 + activeBeat * 0.045;

  if (!firstTrack) {
    return (
      <section
        data-recap-mobile="first-track"
        aria-label="Primera canción del periodo"
        className="relative flex h-[100dvh] w-full flex-col items-center justify-center overflow-hidden px-6 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-center text-[#170E0A] select-none"
      >
        <h2 className="pm-recap-hero-font text-[clamp(2rem,9vw,2.7rem)] leading-[0.95] font-extrabold">
          Tu historia sonora empieza al darle al play
        </h2>
      </section>
    );
  }

  return (
    <section
      data-recap-mobile="first-track"
      data-recap-paused={isPaused || reducedMotion ? 'true' : 'false'}
      aria-label={`Tu primera canción: ${firstTrack.title}`}
      className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-6 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-[#170E0A] select-none"
    >
      {/* Nivel 1: Contexto */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0, reducedMotion }}
        className="flex flex-col items-center text-center"
      >
        <span className="inline-flex items-center gap-1.5 text-[14px] font-bold text-[#170E0A]/75">
          <Sparkles className="h-4 w-4 text-[#FF6B57]" aria-hidden="true" />
          <span>La primera chispa</span>
        </span>
        <h2 className="pm-recap-display-font mt-1 text-[clamp(1.6rem,7vw,2.1rem)] leading-[1.04] font-bold tracking-[-0.02em] text-[#170E0A]">
          {summary.startedFromLabel
            ? `Así empezó tu música ${summary.startedFromLabel}`
            : `Así estrenaste ${summary.periodLabel}`}
        </h2>
      </motion.div>

      {/* Nivel 2: Portada limpia + disco 2D + sello circular retro fecha/hora */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0.06, reducedMotion }}
        className="relative flex flex-1 flex-col items-center justify-center"
      >
        <div className="relative flex items-center justify-center">
          {/* Vinilo claro/oscuro retro plano asomando */}
          <div
            aria-hidden="true"
            className="absolute -right-7 flex h-[min(44vw,176px)] w-[min(44vw,176px)] items-center justify-center rounded-full bg-[#170E0A]"
            style={{
              backgroundImage:
                'repeating-radial-gradient(circle at center, rgba(255,244,228,0.12) 0px, rgba(255,244,228,0.12) 1px, transparent 1px, transparent 8px)',
            }}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#FF6B57]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#FFF4E4]" />
            </span>
          </div>

          {/* Carátula */}
          <div className="relative z-10 h-[min(52vw,206px)] w-[min(52vw,206px)] overflow-hidden rounded-[26px] border-2 border-[#170E0A]/20 bg-[#FFE4C7]">
            {resolvedCover && !coverFailed ? (
              <img
                src={resolvedCover}
                alt={`Portada de ${firstTrack.title}`}
                onError={() => setCoverFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex h-full w-full items-center justify-center"
                style={{
                  background: `radial-gradient(circle at 30% 30%, ${accentColor}, #FF9F1C 85%)`,
                }}
              >
                <span className="pm-recap-hero-font text-5xl font-extrabold text-[#FFFDF9]">
                  {getRecapInitials(firstTrack.title)}
                </span>
              </div>
            )}
          </div>

          {/* Sello circular fecha/hora */}
          <div
            className="absolute -top-4 -left-4 z-20 flex h-20 w-20 flex-col items-center justify-center rounded-full border-2 border-[#170E0A] bg-[#FF6B57] text-[#FFFDF9]"
            style={{
              transform: `translate3d(0, 0, 0) scale(${stampScale.toFixed(4)}) rotate(-8deg)`,
              transition: reducedMotion ? 'none' : 'transform 140ms var(--ease-recap-out)',
            }}
          >
            <span className="font-mono text-[12px] leading-none font-bold tracking-tight">
              {stamp.dateLabel}
            </span>
            <span className="mt-1 font-mono text-[14px] leading-none font-extrabold tabular-nums">
              {stamp.timeLabel}
            </span>
          </div>
        </div>

        {/* Título + artista flotando directamente sobre crema */}
        <div className="mt-6 flex w-full max-w-[330px] flex-col items-center text-center">
          <h3 className="pm-recap-hero-font line-clamp-2 text-[clamp(1.8rem,8vw,2.45rem)] leading-[0.94] font-extrabold tracking-[-0.025em] text-[#170E0A]">
            {firstTrack.title}
          </h3>
          <p className="pm-recap-editorial-font mt-1.5 line-clamp-1 text-[16px] font-bold text-[#170E0A]/78">
            {firstTrack.artist}
          </p>
        </div>
      </motion.div>

      {/* Nivel 3: Remate abierto con hairline */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0.12, reducedMotion }}
        className="flex flex-col items-center text-center"
      >
        <div className="mb-3 h-px w-24 bg-[#170E0A]/22" aria-hidden="true" />
        <p className="pm-recap-body-font max-w-[30ch] text-[15px] leading-[1.4] font-semibold text-[#170E0A]/80">
          {firstTrack.album
            ? `Sonó desde «${firstTrack.album}» para abrir tu camino.`
            : 'El primer acorde que quedó grabado en tu año.'}
        </p>
      </motion.div>
    </section>
  );
};
