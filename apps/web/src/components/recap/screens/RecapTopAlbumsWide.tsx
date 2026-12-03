import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { PMusicLogo } from '../../PMusicLogo.tsx';
import { TrackArtwork } from '../../TrackArtwork.tsx';
import type { RecapScreenSharedProps } from '../recap-motion.ts';

export type RecapTopAlbumsWideProps = RecapScreenSharedProps & {
  inkTone?: 'dark' | 'light';
};

/**
 * Pantalla 10 (16:9 Panorámica): Estantería de Álbumes sobre papel editorial cálido (#FCEEE3).
 * Tinta oscura (#1D100C), fundas 2D con vinilo asomando a la derecha; cero cajas oscuras.
 */
export const RecapTopAlbumsWide: React.FC<RecapTopAlbumsWideProps> = ({
  summary,
  reducedMotion,
  onNext,
}) => {
  const albums = summary.topAlbums.slice(0, 5);
  const [focusedIdx, setFocusedIdx] = useState(0);
  const activeAlbum = albums[focusedIdx] ?? albums[0] ?? null;

  if (!activeAlbum) {
    return (
      <div
        data-testid="recap-screen-top-albums"
        className="mx-auto flex max-w-xl flex-col items-center px-8 text-center text-[#1D100C]"
      >
        <h2 className="pm-recap-hero-font text-4xl font-extrabold">Sin álbumes registrados</h2>
        <button
          type="button"
          onClick={onNext}
          className="pm-recap-pressable mt-6 inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full bg-[#1D100C] px-6 py-3 text-sm font-semibold text-[#FFFDF9]"
        >
          <span>Continuar</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="recap-screen-top-albums"
      className="mx-auto grid w-full max-w-[1440px] grid-cols-12 items-center gap-10 px-10 text-[#1D100C] lg:gap-14 lg:px-16"
    >
      {/* ── COLUMNA IZQUIERDA (Cols 1-5): Álbum enfocado con disco 2D asomando ── */}
      <div className="col-span-5 flex flex-col items-start text-left">
        <span className="pm-recap-display-font inline-flex items-center rounded-full bg-[#B52B2B] px-3.5 py-1 text-sm font-semibold text-[#FFFDF9]">
          {albums.length === 1 ? 'Tu álbum en bucle' : 'Tus álbumes en bucle'}
        </span>

        <motion.div
          key={activeAlbum.key}
          initial={reducedMotion ? false : { opacity: 0, x: -12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: reducedMotion ? 0.14 : 0.28, ease: [0.23, 1, 0.32, 1] }}
          className="relative mt-5 flex items-center pr-12"
        >
          {/* Disco vinilo plano asomando */}
          <div
            aria-hidden="true"
            className="absolute right-0 flex h-56 w-56 items-center justify-center rounded-full bg-[#1D100C] lg:h-64 lg:w-64"
          >
            <div className="absolute inset-4 rounded-full border border-white/14" />
            <div className="absolute inset-9 rounded-full border border-white/10" />
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#E76F51]">
              <PMusicLogo variant="mark" size={20} color="#1D100C" />
            </div>
          </div>

          <div className="relative z-10 h-60 w-60 overflow-hidden rounded-[22px] border-2 border-[#1D100C]/16 bg-[#FAD9C4] lg:h-68 lg:w-68">
            <TrackArtwork
              src={activeAlbum.thumbnailUrl}
              alt={activeAlbum.title}
              title={activeAlbum.title}
              artistName={activeAlbum.subtitle}
              variant="nowplaying"
              className="h-full w-full"
              imgClassName="h-full w-full object-cover"
            />
          </div>
        </motion.div>

        <h2 className="pm-recap-hero-font mt-5 line-clamp-2 text-3xl font-extrabold leading-tight text-[#1D100C] lg:text-4xl">
          {activeAlbum.title}
        </h2>
        <p className="pm-recap-editorial-font mt-1 text-xl font-bold text-[#1D100C]/76">
          {activeAlbum.subtitle}
        </p>
        <p className="mt-2 font-mono text-sm font-bold text-[#B52B2B]">
          #{focusedIdx + 1} · {activeAlbum.plays.toLocaleString('es-ES')} escuchas ·{' '}
          {activeAlbum.minutes.toLocaleString('es-ES')} min
        </p>
      </div>

      {/* ── COLUMNA DERECHA (Cols 6-12): Estantería horizontal interactiva sin cajas ── */}
      <div className="col-span-7 flex flex-col">
        <div className="flex flex-col">
          {albums.map((al, idx) => {
            const isSelected = idx === focusedIdx;
            return (
              <button
                key={al.key}
                type="button"
                data-recap-interactive="true"
                onClick={(e) => {
                  e.stopPropagation();
                  setFocusedIdx(idx);
                }}
                aria-pressed={isSelected}
                className={`pm-recap-pressable flex min-h-[64px] cursor-pointer items-center gap-4 border-b border-[#1D100C]/16 py-3 text-left transition-opacity duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D100C] ${
                  isSelected ? 'opacity-100' : 'opacity-65 hover:opacity-95'
                }`}
              >
                <span
                  className="pm-recap-hero-font w-9 shrink-0 text-3xl font-extrabold tabular-nums"
                  style={{ color: isSelected ? '#B52B2B' : 'rgba(29, 16, 12, 0.45)' }}
                >
                  {idx + 1}
                </span>

                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[#1D100C]/16">
                  <TrackArtwork
                    src={al.thumbnailUrl}
                    alt={al.title}
                    title={al.title}
                    artistName={al.subtitle}
                    variant="mini"
                    className="h-full w-full"
                    imgClassName="h-full w-full object-cover"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="pm-recap-display-font truncate text-lg font-bold text-[#1D100C]">
                    {al.title}
                  </div>
                  <div className="truncate text-sm font-medium text-[#1D100C]/72">
                    {al.subtitle}
                  </div>
                </div>

                <div className="shrink-0 text-right font-mono text-sm font-bold tabular-nums text-[#1D100C]">
                  {al.minutes} min
                  <span className="ml-2 text-xs font-medium text-[#1D100C]/68">
                    ({al.plays}×)
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-7 flex items-center justify-between">
          <span className="text-xs font-semibold text-[#1D100C]/68">
            Selecciona un disco para abrir su ficha
          </span>
          <button
            type="button"
            onClick={onNext}
            className="pm-recap-pressable pm-recap-display-font inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-full bg-[#1D100C] px-7 py-3 text-base font-semibold text-[#FFFDF9] hover:bg-[#1D100C]/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D100C]"
          >
            <span>Tu pulso horario</span>
            <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
