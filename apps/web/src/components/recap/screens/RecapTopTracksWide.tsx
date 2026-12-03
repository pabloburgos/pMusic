import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { splitArtistCreditsForRecap } from '../../../lib/recap-stats.ts';
import { TrackArtwork } from '../../TrackArtwork.tsx';
import type { RecapScreenSharedProps } from '../recap-motion.ts';

export type RecapTopTracksWideProps = RecapScreenSharedProps & {
  inkTone?: 'dark' | 'light';
};

/**
 * Pantalla 7 (16:9 Panorámica): Escaparate interactivo Top Canciones (#1-#5).
 * Cols 1-5: carátula focal interactiva; Cols 6-12: filas abiertas separadas por línea fina (sin cajas).
 */
export const RecapTopTracksWide: React.FC<RecapTopTracksWideProps> = ({
  summary,
  tracksById,
  beatProgress,
  isPaused,
  reducedMotion,
  onNext,
}) => {
  const tracks = summary.topTracks.slice(0, 5);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const activeTrack = tracks[selectedIdx] ?? tracks[0] ?? null;

  if (!activeTrack) {
    return (
      <div
        data-testid="recap-screen-top-tracks"
        className="mx-auto flex max-w-xl flex-col items-center px-8 text-center text-white"
      >
        <h2 className="pm-recap-hero-font text-4xl font-extrabold">Sin ranking de canciones</h2>
        <button
          type="button"
          onClick={onNext}
          className="pm-recap-pressable mt-6 inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#120826]"
        >
          <span>Continuar</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const matched = tracksById[activeTrack.key];
  const activeCover =
    activeTrack.thumbnailUrl ?? matched?.thumbnailHighUrl ?? matched?.thumbnailUrl;
  const activeArtists = splitArtistCreditsForRecap(activeTrack.subtitle);
  const safeBeat = reducedMotion || isPaused ? 0 : Math.min(1, Math.max(0, beatProgress));

  return (
    <div
      data-testid="recap-screen-top-tracks"
      className="mx-auto grid w-full max-w-[1440px] grid-cols-12 items-center gap-10 px-10 text-white lg:gap-14 lg:px-16"
    >
      {/* ── COLUMNA IZQUIERDA (Cols 1-5): Foco interactivo de la canción elegida ── */}
      <div className="col-span-5 flex flex-col items-start text-left">
        <span className="pm-recap-display-font inline-flex items-center rounded-full bg-[#EC4899] px-3.5 py-1 text-sm font-semibold text-white">
          Tus canciones en bucle
        </span>

        <motion.div
          key={activeTrack.key}
          initial={reducedMotion ? false : { opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: reducedMotion ? 0.14 : 0.28, ease: [0.23, 1, 0.32, 1] }}
          className="relative mt-5"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-4 rounded-[34px] border-2 border-[#22D3EE]/55"
            style={{
              transform: `scale(${(1 + safeBeat * 0.04).toFixed(4)})`,
              transition: reducedMotion ? 'none' : 'transform 140ms var(--ease-recap-out)',
            }}
          />
          <div
            className="relative overflow-hidden rounded-[28px] border-2 border-white/30 bg-[#1E1154]"
            style={{
              width: 'min(36vh, 320px)',
              height: 'min(36vh, 320px)',
            }}
          >
            <TrackArtwork
              trackId={activeTrack.key}
              src={activeCover}
              alt={activeTrack.title}
              title={activeTrack.title}
              artistName={activeTrack.subtitle}
              variant="nowplaying"
              className="h-full w-full"
              imgClassName="h-full w-full object-cover"
            />
          </div>
        </motion.div>

        <div className="mt-5">
          <div className="pm-recap-hero-font text-2xl font-extrabold text-[#22D3EE]">
            #{selectedIdx + 1} · {activeTrack.plays.toLocaleString('es-ES')}{' '}
            {activeTrack.plays === 1 ? 'escucha' : 'escuchas'}
          </div>
          <h2 className="pm-recap-hero-font mt-1 line-clamp-1 text-3xl font-extrabold text-white">
            {activeTrack.title}
          </h2>
          <p className="pm-recap-editorial-font text-lg font-medium text-white/80">
            {activeArtists.join(' · ')} · {(activeTrack.exactMinutes ?? activeTrack.minutes).toLocaleString('es-ES')} min
          </p>
        </div>
      </div>

      {/* ── COLUMNA DERECHA (Cols 6-12): Filas abiertas sin cajas ── */}
      <div className="col-span-7 flex flex-col">
        <div className="flex flex-col">
          {tracks.map((t, idx) => {
            const isSelected = idx === selectedIdx;
            const tr = tracksById[t.key];
            const thumb = t.thumbnailUrl ?? tr?.thumbnailUrl;

            return (
              <button
                key={t.key}
                type="button"
                data-recap-interactive="true"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedIdx(idx);
                }}
                aria-pressed={isSelected}
                className={`pm-recap-pressable group flex min-h-[64px] cursor-pointer items-center gap-4 border-b border-white/16 py-3 text-left transition-opacity duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                  isSelected ? 'opacity-100' : 'opacity-72 hover:opacity-95'
                }`}
              >
                <span
                  className="pm-recap-hero-font w-9 shrink-0 text-3xl font-extrabold tabular-nums"
                  style={{ color: isSelected ? '#22D3EE' : 'rgba(255,255,255,0.5)' }}
                >
                  {idx + 1}
                </span>

                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-white/20">
                  <TrackArtwork
                    trackId={t.key}
                    src={thumb}
                    alt={t.title}
                    title={t.title}
                    artistName={t.subtitle}
                    variant="mini"
                    className="h-full w-full"
                    imgClassName="h-full w-full object-cover"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <div
                    className={`pm-recap-display-font truncate text-lg font-bold ${
                      isSelected ? 'text-white' : 'text-white/90'
                    }`}
                  >
                    {t.title}
                  </div>
                  <div className="truncate text-sm text-white/70">{t.subtitle}</div>
                </div>

                <div className="shrink-0 text-right font-mono text-sm font-bold tabular-nums text-white">
                  <span>{t.plays}×</span>
                  <span className="ml-3 text-xs font-medium text-white/70">
                    {t.minutes} min
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-7 flex items-center justify-between">
          <span className="text-xs font-medium text-white/70">
            Toca cualquier canción para enfocarla
          </span>
          <button
            type="button"
            onClick={onNext}
            className="pm-recap-pressable pm-recap-display-font inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-full bg-white px-7 py-3 text-base font-semibold text-[#120826] hover:bg-white/92 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <span>Tu artista #1</span>
            <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
