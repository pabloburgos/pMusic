import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  formatRecapExactDuration,
  getRecapInitials,
  RECAP_EASE_OUT,
  recapLevelItemVariants,
  type RecapScreenSharedProps,
  useRecapCoverUrl,
} from '../recap-motion.ts';

const ArtistOrbitRow: React.FC<{
  artistKey: string;
  rank: number;
  name: string;
  durationText: string;
  plays: number;
  rawThumb?: string;
  reducedMotion: boolean;
}> = ({ artistKey, rank, name, durationText, plays, rawThumb, reducedMotion }) => {
  const portraitUrl = useRecapCoverUrl(artistKey, rawThumb);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [portraitUrl, artistKey]);

  const isLead = rank === 1;
  // Staggered organic horizontal offset (zero repetitive boxes)
  const offsetX = rank % 2 === 0 ? 12 : 0;

  return (
    <motion.li
      initial={
        reducedMotion
          ? { opacity: 1 }
          : { opacity: 0, transform: `translate3d(${offsetX - 18}px, 0px, 0px)` }
      }
      animate={{ opacity: 1, transform: `translate3d(${offsetX}px, 0px, 0px)` }}
      transition={
        reducedMotion
          ? { duration: 0.16 }
          : { duration: 0.36, delay: (rank - 1) * 0.06, ease: RECAP_EASE_OUT }
      }
      className="flex items-center justify-between gap-3 py-2"
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="relative shrink-0">
          <div
            className={`overflow-hidden rounded-full bg-[#071D49] ${
              isLead ? 'h-14 w-14 ring-2 ring-[#00E5FF]' : 'h-11 w-11 ring-1 ring-white/28'
            }`}
          >
            {portraitUrl && !failed ? (
              <img
                src={portraitUrl}
                alt={name}
                onError={() => setFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-xs font-extrabold text-white">
                {getRecapInitials(name)}
              </div>
            )}
          </div>
          <span
            className={`pm-recap-hero-font absolute -top-1 -left-1 flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-extrabold ${
              isLead ? 'bg-[#00E5FF] text-[#04142B]' : 'bg-white text-[#06193D]'
            }`}
          >
            {rank}
          </span>
        </div>

        <div className="min-w-0">
          <p
            className={`pm-recap-display-font truncate leading-tight font-bold text-white ${
              isLead ? 'text-[19px]' : 'text-[16px]'
            }`}
          >
            {name}
          </p>
          <p className="pm-recap-body-font text-[12px] font-medium text-white/75">
            {plays} {plays === 1 ? 'escucha' : 'escuchas'}
          </p>
        </div>
      </div>

      <span className="pm-recap-hero-font shrink-0 tabular-nums text-[17px] font-extrabold text-[#00E5FF]">
        {durationText}
      </span>
    </motion.li>
  );
};

/**
 * Pantalla 9 (9:16 móvil): Collage escalonado Top Artistas (#1..#5) sobre cian/cobalto #06193D.
 * Retratos circulares + línea de pulso 2D vertical conectora (cero cajas).
 */
export const RecapTopArtistsMobile: React.FC<RecapScreenSharedProps> = ({
  summary,
  tracksById,
  reducedMotion,
}) => {
  const artists = summary.topArtists.slice(0, 5);

  const resolveThumb = (artistName: string, directThumb?: string) => {
    if (directThumb) return directThumb;
    const low = artistName.trim().toLowerCase();
    const match = Object.values(tracksById).find((t) =>
      t.artists.some((a) => a.name.trim().toLowerCase() === low)
    );
    return match?.thumbnailHighUrl ?? match?.thumbnailUrl;
  };

  return (
    <section
      data-recap-mobile="top-artists"
      aria-label="Tus artistas más escuchados"
      className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-5 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-white select-none"
    >
      {/* Nivel 1 */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0, reducedMotion }}
      >
        <span className="pm-recap-display-font text-[14px] font-semibold text-[#00E5FF]">
          Tu constelación
        </span>
        <h2 className="pm-recap-hero-font mt-0.5 text-[clamp(2.1rem,9.5vw,2.85rem)] leading-[0.88] font-extrabold tracking-[-0.03em] text-white">
          Top {artists.length} artistas
        </h2>
      </motion.div>

      {/* Nivel 2: Fila escalonada con línea conectora SVG 2D */}
      <div className="relative my-auto pr-3">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-6 bottom-6 left-7 w-px bg-gradient-to-b from-[#00E5FF]/65 via-[#3B82F6]/45 to-transparent"
        />

        <ol className="relative flex flex-col">
          {artists.map((artist, idx) => (
            <ArtistOrbitRow
              key={artist.key}
              artistKey={artist.key}
              rank={idx + 1}
              name={artist.title}
              durationText={formatRecapExactDuration(
                artist.exactMinutes,
                artist.minutes,
                artist.durationSec
              )}
              plays={artist.plays}
              rawThumb={resolveThumb(artist.title, artist.thumbnailUrl)}
              reducedMotion={reducedMotion}
            />
          ))}
        </ol>
      </div>

      {/* Nivel 3 */}
      <motion.p
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0.16, reducedMotion }}
        className="pm-recap-body-font text-center text-[13px] font-medium text-white/78"
      >
        {summary.uniqueArtists} artistas distintos en {summary.periodLabel}
      </motion.p>
    </section>
  );
};
