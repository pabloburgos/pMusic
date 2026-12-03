import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  getRecapInitials,
  RECAP_EASE_OUT,
  recapLevelItemVariants,
  type RecapScreenSharedProps,
  useRecapCoverUrl,
} from '../recap-motion.ts';

const AlbumSleeveRow: React.FC<{
  albumKey: string;
  rank: number;
  title: string;
  artist: string;
  plays: number;
  rawThumb?: string;
  reducedMotion: boolean;
}> = ({ albumKey, rank, title, artist, plays, rawThumb, reducedMotion }) => {
  const coverUrl = useRecapCoverUrl(albumKey, rawThumb);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [coverUrl, albumKey]);

  const isLead = rank === 1;

  return (
    <motion.li
      initial={
        reducedMotion
          ? { opacity: 1 }
          : { opacity: 0, transform: 'translate3d(18px, 0px, 0px)' }
      }
      animate={{ opacity: 1, transform: 'translate3d(0px, 0px, 0px)' }}
      transition={
        reducedMotion
          ? { duration: 0.16 }
          : { duration: 0.36, delay: (rank - 1) * 0.06, ease: RECAP_EASE_OUT }
      }
      className="flex items-center justify-between gap-3 border-b border-[#1D100C]/14 py-2.5 last:border-b-0"
    >
      <div className="flex min-w-0 items-center gap-4">
        {/* Funda cuadrada + vinilo 2D asomando */}
        <div className="relative shrink-0 pr-3">
          <div
            aria-hidden="true"
            className={`absolute top-1/2 right-0 -translate-y-1/2 rounded-full bg-[#1D100C] ${
              isLead ? 'h-12 w-12' : 'h-10 w-10'
            }`}
          >
            <span className="absolute inset-0 m-auto h-3 w-3 rounded-full bg-[#E76F51]" />
          </div>

          <div
            className={`relative z-10 overflow-hidden rounded-[12px] border border-[#1D100C]/20 bg-[#FAD9C4] ${
              isLead ? 'h-14 w-14' : 'h-12 w-12'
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
              <div className="flex h-full w-full items-center justify-center bg-[#E76F51] text-xs font-extrabold text-[#FFFDF9]">
                {getRecapInitials(title)}
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex items-baseline gap-1.5">
            <span className="pm-recap-hero-font text-[15px] font-extrabold text-[#B52B2B]">
              #{rank}
            </span>
            <p
              className={`pm-recap-display-font truncate leading-tight font-bold text-[#1D100C] ${
                isLead ? 'text-[17px]' : 'text-[15px]'
              }`}
            >
              {title}
            </p>
          </div>
          <p className="pm-recap-body-font truncate text-[13px] font-medium text-[#1D100C]/72">
            {artist}
          </p>
        </div>
      </div>

      <span className="pm-recap-hero-font shrink-0 tabular-nums text-[20px] font-extrabold text-[#B52B2B]">
        {plays}
      </span>
    </motion.li>
  );
};

/**
 * Pantalla 10 (9:16 móvil): Estantería de Álbumes en Bucle — Tinta oscura sobre papel terracota #FCEEE3.
 * Discos apilados 2D sin cajas de tablero; copy singular si solo existe 1 álbum.
 */
export const RecapTopAlbumsMobile: React.FC<RecapScreenSharedProps> = ({
  summary,
  tracksById,
  reducedMotion,
}) => {
  const albums = summary.topAlbums.slice(0, 4);
  const isSingle = albums.length === 1;

  const resolveThumb = (albumTitle: string, directThumb?: string) => {
    if (directThumb) return directThumb;
    const low = albumTitle.trim().toLowerCase();
    const match = Object.values(tracksById).find(
      (t) => (t.album?.name ?? '').trim().toLowerCase() === low
    );
    return match?.thumbnailHighUrl ?? match?.thumbnailUrl;
  };

  return (
    <section
      data-recap-mobile="top-albums"
      aria-label={isSingle ? 'Tu álbum en bucle' : 'Tus álbumes más escuchados'}
      className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-5 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-[#1D100C] select-none"
    >
      {/* Nivel 1 */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0, reducedMotion }}
      >
        <span className="pm-recap-display-font text-[14px] font-bold text-[#B52B2B]">
          Colección en bucle
        </span>
        <h2 className="pm-recap-hero-font mt-0.5 text-[clamp(2rem,9vw,2.75rem)] leading-[0.9] font-extrabold tracking-[-0.03em] text-[#1D100C]">
          {isSingle ? 'Tu álbum en bucle' : `Top ${albums.length} álbumes`}
        </h2>
      </motion.div>

      {/* Nivel 2: Discos 2D abiertos */}
      <ol className="my-auto flex flex-col">
        {albums.map((album, idx) => (
          <AlbumSleeveRow
            key={album.key}
            albumKey={album.key}
            rank={idx + 1}
            title={album.title}
            artist={album.subtitle || 'Artista'}
            plays={album.plays}
            rawThumb={resolveThumb(album.title, album.thumbnailUrl)}
            reducedMotion={reducedMotion}
          />
        ))}
      </ol>

      {/* Nivel 3 */}
      <motion.p
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0.16, reducedMotion }}
        className="pm-recap-body-font text-center text-[13px] font-semibold text-[#1D100C]/74"
      >
        Los discos que más giraron durante {summary.periodLabel}
      </motion.p>
    </section>
  );
};
