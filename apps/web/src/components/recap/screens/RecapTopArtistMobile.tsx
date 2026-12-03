import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  formatRecapExactDuration,
  getRecapInitials,
  recapLevelItemVariants,
  type RecapScreenSharedProps,
  useRecapCoverUrl,
} from '../recap-motion.ts';

function formatSinceMonthYear(iso: string | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const month = d.toLocaleDateString('es-ES', { month: 'long' });
  return `${month} ${d.getFullYear()}`;
}

/**
 * Pantalla 8 (9:16 móvil): Artista #1 (Monolito editorial).
 * Retrato circular con aura térmica al beat + sello histórico real + cifras flotantes sin cajas.
 */
export const RecapTopArtistMobile: React.FC<RecapScreenSharedProps> = ({
  summary,
  tracksById,
  accentColor,
  beatProgress,
  isPaused,
  reducedMotion,
}) => {
  const topArtist = summary.topArtists[0] ?? null;

  const fallbackThumb = useMemo(() => {
    if (!topArtist) return undefined;
    if (topArtist.thumbnailUrl) return topArtist.thumbnailUrl;
    const lower = topArtist.title.trim().toLowerCase();
    const match = Object.values(tracksById).find((t) =>
      t.artists.some((a) => a.name.trim().toLowerCase() === lower)
    );
    return match?.thumbnailHighUrl ?? match?.thumbnailUrl;
  }, [topArtist, tracksById]);

  const resolvedPortrait = useRecapCoverUrl(topArtist?.key, fallbackThumb);
  const [imgErr, setImgErr] = useState(false);

  useEffect(() => {
    setImgErr(false);
  }, [resolvedPortrait, topArtist?.key]);

  const activeBeat = !isPaused && !reducedMotion ? Math.min(1, Math.max(0, beatProgress)) : 0;
  const haloScale = 1 + activeBeat * 0.08;

  if (!topArtist) {
    return (
      <section
        data-recap-mobile="top-artist"
        aria-label="Artista número 1"
        className="relative flex h-[100dvh] w-full flex-col items-center justify-center overflow-hidden px-6 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-center text-white select-none"
      >
        <h2 className="pm-recap-hero-font text-[clamp(2rem,9vw,2.6rem)] font-extrabold">
          Sin artista destacado aún
        </h2>
      </section>
    );
  }

  const sinceLabel = formatSinceMonthYear(topArtist.firstListenAt);
  const durationText = formatRecapExactDuration(
    topArtist.exactMinutes,
    topArtist.minutes,
    topArtist.durationSec
  );

  return (
    <section
      data-recap-mobile="top-artist"
      data-recap-paused={isPaused || reducedMotion ? 'true' : 'false'}
      aria-label={`Tu artista número 1: ${topArtist.title}`}
      className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-6 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-white select-none"
    >
      {/* Nivel 1: Contexto */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0, reducedMotion }}
        className="flex flex-col items-center text-center"
      >
        <span className="pm-recap-display-font text-[14px] font-semibold text-[#FFB703]">
          Artista protagonista
        </span>
        <p className="pm-recap-body-font mt-0.5 text-[14px] font-medium text-white/80">
          La voz que más volvió a tus oídos
        </p>
      </motion.div>

      {/* Nivel 2: Retrato circular con aura 2D + nombre monumental */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0.06, reducedMotion }}
        className="relative flex flex-1 flex-col items-center justify-center text-center"
      >
        <div className="relative flex items-center justify-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
            style={{
              transform: `translate3d(0, 0, 0) scale(${haloScale.toFixed(4)})`,
              transition: reducedMotion ? 'none' : 'transform 140ms var(--ease-recap-out)',
            }}
          >
            <span
              className="absolute h-[min(56vw,220px)] w-[min(56vw,220px)] rounded-full border-2"
              style={{ borderColor: '#FFB70366' }}
            />
            <span
              className="absolute h-[min(66vw,260px)] w-[min(66vw,260px)] rounded-full border"
              style={{ borderColor: '#FF4D6D4D' }}
            />
          </div>

          <div className="relative h-[min(46vw,184px)] w-[min(46vw,184px)] overflow-hidden rounded-full border-2 border-[#FFB703] bg-[#360D09]">
            {resolvedPortrait && !imgErr ? (
              <img
                src={resolvedPortrait}
                alt={topArtist.title}
                onError={() => setImgErr(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex h-full w-full items-center justify-center"
                style={{
                  background: `radial-gradient(circle at 30% 30%, ${accentColor}, #8A1E15 80%)`,
                }}
              >
                <span className="pm-recap-hero-font text-5xl font-extrabold text-white">
                  {getRecapInitials(topArtist.title)}
                </span>
              </div>
            )}
          </div>

          <span className="pm-recap-hero-font absolute -bottom-2 rounded-full bg-[#FFB703] px-3.5 py-0.5 text-[16px] font-extrabold text-[#1A0A04]">
            #1
          </span>
        </div>

        <h2 className="pm-recap-editorial-font mt-6 line-clamp-2 max-w-[14ch] text-[clamp(2.15rem,9.5vw,3rem)] leading-[0.94] font-extrabold tracking-[-0.03em] text-white">
          {topArtist.title}
        </h2>

        {sinceLabel && (
          <p className="pm-recap-display-font mt-2 text-[14px] font-semibold text-[#FFB703]">
            Contigo desde {sinceLabel}
          </p>
        )}
      </motion.div>

      {/* Nivel 3: Métricas abiertas flotantes con divisor fino */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0.14, reducedMotion }}
        className="flex flex-col items-center"
      >
        <div className="flex items-center justify-center gap-6">
          <div className="text-center">
            <span className="pm-recap-hero-font block tabular-nums text-[clamp(2rem,8.5vw,2.6rem)] leading-[0.88] font-extrabold text-white">
              {durationText}
            </span>
            <span className="pm-recap-body-font mt-1 block text-[12px] font-semibold text-white/75">
              escuchados
            </span>
          </div>

          <span aria-hidden="true" className="h-9 w-px bg-white/28" />

          <div className="text-center">
            <span className="pm-recap-hero-font block tabular-nums text-[clamp(2rem,8.5vw,2.6rem)] leading-[0.88] font-extrabold text-[#FFB703]">
              {topArtist.plays.toLocaleString('es-ES')}
            </span>
            <span className="pm-recap-body-font mt-1 block text-[12px] font-semibold text-white/75">
              {topArtist.plays === 1 ? 'vez' : 'veces'}
            </span>
          </div>
        </div>

        {topArtist.topTrackTitle && (
          <p className="pm-recap-body-font mt-3 line-clamp-1 text-center text-[13px] font-medium text-white/80">
            Tema insignia: <span className="font-bold text-white">{topArtist.topTrackTitle}</span>
          </p>
        )}
      </motion.div>
    </section>
  );
};
