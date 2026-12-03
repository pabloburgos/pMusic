import React from 'react';
import { ArrowRight, Check, ListMusic } from 'lucide-react';
import { TrackArtwork } from '../../TrackArtwork.tsx';
import type { RecapPlaylistCtaProps } from '../recap-motion.ts';

export type RecapPlaylistCtaWideProps = RecapPlaylistCtaProps;

/**
 * Pantalla 13 (16:9 Panorámica): Tu Banda Sonora Recap sobre cinta neón violeta/lima (#14092E).
 * Mosaico plano 2×2 a la izquierda + listado abierto sin cajas + CTA 52px a la derecha.
 */
export const RecapPlaylistCtaWide: React.FC<RecapPlaylistCtaWideProps> = ({
  summary,
  tracksById,
  onSaveTopPlaylist,
  playlistSavedState,
  onNext,
}) => {
  const top10 = summary.topTracks.slice(0, 10);
  const mosaicTracks = top10.slice(0, 4);
  const previewRows = top10.slice(0, 5);
  const remaining = Math.max(0, top10.length - previewRows.length);

  return (
    <div
      data-testid="recap-screen-playlist-cta"
      className="mx-auto grid w-full max-w-[1440px] grid-cols-12 items-center gap-10 px-10 text-white lg:gap-14 lg:px-16"
    >
      {/* ── COLUMNA IZQUIERDA (Cols 1-5): Mosaico plano 2×2 de portadas ── */}
      <div className="col-span-5 flex items-center justify-center">
        <div
          className={`relative grid gap-2.5 overflow-hidden rounded-[28px] border-2 border-[#C8FF32]/70 p-2.5 ${
            mosaicTracks.length >= 4 ? 'grid-cols-2' : mosaicTracks.length >= 2 ? 'grid-cols-2' : 'grid-cols-1'
          }`}
          style={{
            width: 'min(42vh, 370px)',
            height: 'min(42vh, 370px)',
          }}
        >
          {mosaicTracks.map((t) => {
            const matched = tracksById[t.key];
            const src = t.thumbnailUrl ?? matched?.thumbnailHighUrl ?? matched?.thumbnailUrl;
            return (
              <div key={t.key} className="h-full w-full overflow-hidden rounded-2xl">
                <TrackArtwork
                  trackId={t.key}
                  src={src}
                  alt={t.title}
                  title={t.title}
                  artistName={t.subtitle}
                  variant="card"
                  className="h-full w-full"
                  imgClassName="h-full w-full object-cover"
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* ── COLUMNA DERECHA (Cols 6-12): Listado abierto + CTA neón lima ── */}
      <div className="col-span-7 flex flex-col items-start text-left">
        <span className="pm-recap-display-font inline-flex items-center rounded-full bg-[#C8FF32] px-3.5 py-1 text-sm font-semibold text-[#0B1404]">
          Tu banda sonora Recap
        </span>

        <h2
          className="pm-recap-hero-font mt-3 font-extrabold tracking-[-0.03em] text-white"
          style={{
            fontSize: 'clamp(2.3rem, 4.2vw, 3.8rem)',
            lineHeight: 0.96,
          }}
        >
          Llévate tu {summary.periodLabel} en una playlist
        </h2>

        {/* Preview abierto de canciones con divisores finos (sin caja) */}
        <div className="mt-5 w-full max-w-xl">
          {previewRows.map((t, idx) => (
            <div
              key={t.key}
              className="flex items-center justify-between gap-3 border-b border-white/16 py-2.5 text-sm"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="pm-recap-hero-font w-5 shrink-0 font-extrabold text-[#C8FF32]">
                  {idx + 1}
                </span>
                <span className="truncate font-semibold text-white">{t.title}</span>
                <span className="truncate text-white/70">· {t.subtitle}</span>
              </div>
              <span className="shrink-0 font-mono text-xs font-semibold text-white/75">
                {t.plays}×
              </span>
            </div>
          ))}
          {remaining > 0 && (
            <p className="mt-2 text-xs font-semibold text-[#C8FF32]">
              + {remaining} {remaining === 1 ? 'canción más' : 'canciones más'} en tu biblioteca
            </p>
          )}
        </div>

        <div className="mt-7 flex flex-wrap items-center gap-4">
          <button
            type="button"
            data-recap-interactive="true"
            data-testid="recap-playlist-cta-save-btn"
            disabled={playlistSavedState === 'saving' || playlistSavedState === 'saved'}
            onClick={(e) => {
              e.stopPropagation();
              void onSaveTopPlaylist();
            }}
            className="pm-recap-pressable pm-recap-display-font inline-flex min-h-[52px] cursor-pointer items-center gap-2.5 rounded-full bg-[#C8FF32] px-7 py-3 text-base font-bold text-[#0B1404] hover:brightness-95 disabled:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {playlistSavedState === 'saved' ? (
              <>
                <Check className="h-5 w-5" aria-hidden="true" />
                <span>Guardada en tu biblioteca</span>
              </>
            ) : playlistSavedState === 'saving' ? (
              <span>Guardando playlist…</span>
            ) : playlistSavedState === 'error' ? (
              <span>Reintentar guardado</span>
            ) : (
              <>
                <ListMusic className="h-5 w-5" aria-hidden="true" />
                <span>Guardar playlist Top</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            className="pm-recap-pressable pm-recap-display-font inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full bg-white/16 px-6 py-3 text-sm font-semibold text-white hover:bg-white/24 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <span>Ver lámina final</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
